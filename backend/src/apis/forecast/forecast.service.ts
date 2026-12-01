import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { commitmentLabel } from '@apis/budget-commitments/commitment-label';
import { consumptionTrend, proposedPrice } from '@apis/spending/consumption-price';
import {
  alertOf,
  aggregate,
  chapterType,
  currentYearPlan,
  withEmptyChapters,
  type FcBalanceInput,
  type FcChapterYear,
  type FcCommitment,
  type FcCurrentPlan,
  type FcNextPlan,
  type FcUtility,
  type FcUtilityYear,
  nextYearPlan,
  utilityYears,
  withFees,
} from '@apis/spending/chapter-forecast';
import {
  chapterFee,
  FEE_HISTORY_DAYS,
  FEE_WINDOW_DAYS,
  type ChapterFee,
  type FeeShare,
} from '@apis/spending/chapter-fee';
import { chaptersYearSummary, type ChapterYearSummary } from '@apis/spending/chapter-year';
import type { StatsLine } from '@apis/spending/chapter-utility-stats';
import { utilitiesPaidOnOtherChapters } from '@apis/spending/paid-elsewhere.sql';
import {
  buildDailyConsumption,
  type ConsumptionRecord,
  fromDay,
  toDay,
  todayDay,
} from '@apis/utility-consumptions/consumption-calculator';
import type { SupplyEventLike } from '@apis/utility-supply/supply-state';
import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import { ChapterForecast } from './entity/chapter-forecast.entity';
import { ForecastChapterSetting } from './entity/forecast-chapter-setting.entity';
import { ForecastSetting } from './entity/forecast-setting.entity';
import * as q from './forecast.queries';
import {
  currentHeadline,
  currentSteps,
  nextHeadline,
  nextSteps,
  type CurrentHeadline,
  type CurrentStep,
  type NextHeadline,
  type NextStep,
} from './forecast-view';

type Row = Record<string, unknown>;
export type ForecastTab = HardTypeEnum | 'MIXED';

const TAB_ORDER: ForecastTab[] = [
  HardTypeEnum.LIGHT,
  HardTypeEnum.GAS,
  HardTypeEnum.WATER,
  HardTypeEnum.INTERNET,
  'MIXED',
];
const BATCH = 200;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const bool = (v: unknown): boolean => v === true || Number(v) === 1;
const round2 = (n: number): number => Math.round(n * 100) / 100;

interface ChapterInfo {
  id: number;
  label: string;
  destination: string | null;
  hard_type: HardTypeEnum | null;
}

export interface UtilityForecast {
  id: number;
  utility_code: string | null;
  hard_type: HardTypeEnum | null;
  chapter_id: number | null;
  tab: ForecastTab | null;
  source: FcUtilityYear['source'];
  unit_price: number | null;
  years: FcUtilityYear[];
}

// Ultimo calcolo completo: le risposte e la cache vengono da qui, così pagina,
// export e segnalazioni coincidono.
interface Computation {
  computed_at: Date;
  today: number;
  year: number;
  chapters: Map<number, ChapterInfo>;
  tabOfChapter: Map<number, ForecastTab>;
  utilities: UtilityForecast[];
  rows: (FcChapterYear & { tab: ForecastTab })[];
  types: Map<HardTypeEnum, { proposed_price: number | null; trend: number }>;
  settings: Map<string, { unit_price: number | null; increase_pct: number | null }>;
  // Canoni per capitolo (fatture senza righe su utenze).
  fees: Map<number, ChapterFee>;
}

// Esito del capitolo nell'anno in corso.
export type CurrentOutcome = 'ok' | 'commit' | 'receive' | 'variation';

export interface ChapterFeeView {
  billed: number;
  expected: number;
  annual: number;
  manual: boolean;
  ended: boolean;
  increase_pct: number | null;
}

export interface CurrentRow {
  chapter_id: number;
  label: string;
  destination: string | null;
  utilities: number;
  billed: number;
  // Ancora da fatturare fino al 31/12 (consumi + canoni).
  to_bill: number;
  total: number;
  committed: number;
  remaining: number;
  to_commit: number | null;
  // Impegni rimasti + da impegnare − ancora da fatturare.
  difference: number;
  outcome: CurrentOutcome;
  fee: ChapterFeeView | null;
  non_supply_remaining: number;
  paid_elsewhere: number;
  coverage: number;
  alert: 'short' | 'insufficient_data' | null;
}

export interface NextRow {
  chapter_id: number;
  label: string;
  destination: string | null;
  // Spesa stimata dell'anno in corso (fatturato + ancora da fatturare).
  current_total: number;
  // Aumento delle bollette del tipo; null nei Misti.
  usage_increase_pct: number | null;
  // Aumento del canone; null senza canone.
  fee_increase_pct: number | null;
  has_fee: boolean;
  need: number;
  budget: number | null;
  budget_source: 'initial' | 'adjusted' | null;
  difference: number | null;
}

export interface TypeView {
  hard_type: ForecastTab;
  computed_at: string;
  year: number;
  setting: {
    proposed_price: number | null;
    unit_price: number | null;
    increase_pct: number | null;
    trend: number | null;
  };
  current: {
    headline: CurrentHeadline;
    steps: CurrentStep[];
    rows: CurrentRow[];
    commitments: { id: number; label: string; chapter_id: number }[];
    without_chapter: { utilities: number; billed: number; to_bill: number };
  };
  next: {
    headline: NextHeadline;
    steps: NextStep[];
    rows: NextRow[];
    without_chapter: { utilities: number; need: number };
  };
}

export interface ForecastSummary {
  computed_at: string;
  year: number;
  types: { hard_type: ForecastTab; current: CurrentHeadline; next: NextHeadline }[];
}

const isHardType = (v: string): v is HardTypeEnum =>
  (Object.values(HardTypeEnum) as string[]).includes(v);

// Fabbisogno per tipo di utenza: carica tutte le utenze, calcola con le
// funzioni pure di spending/chapter-forecast.ts, tiene l'ultimo calcolo in
// memoria e una cache per capitolo letta dalle segnalazioni. Impegni e
// stanziamenti si leggono al momento. Scrittura di sistema: nessun audit.
@Injectable()
export class ForecastService {
  private readonly logger = new Logger(ForecastService.name);
  private chain: Promise<unknown> = Promise.resolve();
  private queued: Promise<void> | null = null;
  private last: Computation | null = null;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ForecastSetting)
    private readonly settingRepo: Repository<ForecastSetting>,
    @InjectRepository(ForecastChapterSetting)
    private readonly chapterSettingRepo: Repository<ForecastChapterSetting>,
  ) {}

  private get m(): EntityManager {
    return this.dataSource.manager;
  }

  // Un giro alla volta; le richieste durante un giro ne fanno partire uno solo
  // dopo. Un giro fallito non blocca i successivi.
  refresh(): Promise<void> {
    if (this.queued) return this.queued;
    const next = this.chain
      .catch(() => undefined)
      .then(async () => {
        this.queued = null;
        await this.computeAndStore();
      });
    this.queued = next;
    this.chain = next;
    return next;
  }

  requestRefresh(): void {
    void this.refresh().catch((e: Error) =>
      this.logger.error('Ricalcolo del fabbisogno fallito', e),
    );
  }

  protected async computeAndStore(): Promise<void> {
    const c = await this.compute({});
    await this.writeCache(c);
    this.last = c;
  }

  private async current(): Promise<Computation> {
    if (!this.last) await this.refresh();
    if (!this.last) throw new BadRequestException('Fabbisogno non ancora calcolato, riprova.');
    return this.last;
  }

  async summary(): Promise<ForecastSummary> {
    const c = await this.current();
    const tabs = TAB_ORDER.filter(
      (t) => c.rows.some((r) => r.tab === t) || [...c.tabOfChapter.values()].includes(t),
    );
    const types: ForecastSummary['types'] = [];
    for (const tab of tabs) {
      const v = await this.view(c, tab);
      types.push({ hard_type: tab, current: v.current.headline, next: v.next.headline });
    }
    return { computed_at: c.computed_at.toISOString(), year: c.year, types };
  }

  async typeView(tab: string, asOf?: string): Promise<TypeView> {
    if (!isHardType(tab) && tab !== 'MIXED') {
      throw new BadRequestException('Tipo di utenza non valido.');
    }
    const c = asOf ? await this.compute({ asOf }) : await this.current();
    return this.view(c, tab);
  }

  async chapterUtilities(chapterId: number): Promise<UtilityForecast[]> {
    const c = await this.current();
    return c.utilities.filter((u) => u.chapter_id === chapterId);
  }

  async setSetting(
    tab: string,
    values: { unit_price: number | null; increase_pct: number | null },
    userId: number,
  ): Promise<TypeView> {
    if (!isHardType(tab)) throw new BadRequestException('Tipo di utenza non valido.');
    if (values.unit_price === null && values.increase_pct === null) {
      await this.settingRepo.delete({ hard_type: tab });
    } else {
      await this.settingRepo.upsert({ hard_type: tab, ...values, updated_by_user_id: userId }, [
        'hard_type',
      ]);
    }
    await this.refresh();
    return this.view(await this.current(), tab);
  }

  // Canone annuo a mano e aumento del canone di un capitolo. Riga senza valori
  // = eliminata (canone dalle fatture, nessun aumento).
  async setChapterSetting(
    chapterId: number,
    values: { fee_annual: number | null; fee_increase_pct: number | null },
    userId: number,
  ): Promise<TypeView> {
    const exists = await q.chapterExists(this.m, chapterId);
    if (!exists) throw new BadRequestException('Capitolo inesistente o eliminato.');
    if (values.fee_annual !== null && values.fee_annual < 0) {
      throw new BadRequestException('Il canone annuo non può essere negativo.');
    }
    if (
      values.fee_increase_pct !== null &&
      (values.fee_increase_pct < -100 || values.fee_increase_pct > 1000)
    ) {
      throw new BadRequestException("L'aumento del canone deve essere tra -100 % e 1000 %.");
    }
    if (values.fee_annual === null && values.fee_increase_pct === null) {
      await this.chapterSettingRepo.delete({ budget_chapter_id_fk: chapterId });
    } else {
      await this.chapterSettingRepo.upsert(
        { budget_chapter_id_fk: chapterId, ...values, updated_by_user_id: userId },
        ['budget_chapter_id_fk'],
      );
    }
    await this.refresh();
    const c = await this.current();
    const tab = c.tabOfChapter.get(chapterId) ?? HardTypeEnum.LIGHT;
    return this.view(c, tab);
  }

  // Calcolo completo. Con asOf «come se fosse» quel giorno: dati successivi
  // ignorati (prova di validità), niente cache.
  private async compute(opts: { asOf?: string }): Promise<Computation> {
    const today = opts.asOf ? toDay(opts.asOf) : todayDay();
    const cutoff = fromDay(today);
    const year = new Date(today * 86_400_000).getUTCFullYear();
    const years = [year - 1, year, year + 1];
    const since = `${year - 3}-01-01`;

    const chapterRows = await q.chapters(this.m);
    const chapters = new Map<number, ChapterInfo>(
      chapterRows.map((b) => [
        Number(b.id),
        {
          id: Number(b.id),
          label: `${String(b.chapter_code)}/${String(b.article ?? 0)}${b.description ? ` — ${String(b.description)}` : ''}`,
          destination: (b.destination as string | null) ?? null,
          hard_type: (b.hard_type as HardTypeEnum | null) ?? null,
        },
      ]),
    );
    const utilityRows = await q.utilities(this.m);
    const all = await this.loadUtilities(utilityRows, since, cutoff);

    const settings = new Map(
      (await this.settingRepo.find()).map((s) => [
        s.hard_type,
        { unit_price: num(s.unit_price), increase_pct: num(s.increase_pct) },
      ]),
    );
    // Canoni per capitolo, prima delle utenze: un'utenza senza righe proprie in
    // un capitolo con canone attivo è pagata nel canone.
    const chapterSettings = new Map(
      (await this.chapterSettingRepo.find()).map((s) => [
        Number(s.budget_chapter_id_fk),
        { fee_annual: num(s.fee_annual), fee_increase_pct: num(s.fee_increase_pct) },
      ]),
    );
    const feeSince = fromDay(Math.min(toDay(`${year}-01-01`), today - FEE_HISTORY_DAYS));
    const sharesBy = new Map<number, FeeShare[]>();
    for (const r of await q.feeShares(this.m, feeSince, cutoff, year)) {
      const id = Number(r.chapter_id);
      if (!chapters.has(id)) continue;
      const list = sharesBy.get(id) ?? [];
      list.push({
        amount: Number(r.amount),
        fiscal_year: Number(r.fiscal_year),
        invoice_date: String(r.invoice_date),
      });
      sharesBy.set(id, list);
    }
    const fees = new Map<number, ChapterFee>();
    for (const id of new Set([...sharesBy.keys(), ...chapterSettings.keys()])) {
      if (!chapters.has(id)) continue;
      const fee = chapterFee(sharesBy.get(id) ?? [], chapterSettings.get(id), today, year);
      if (fee.has_fee) fees.set(id, fee);
    }

    const dailies = new Map(all.map((u) => [u.id, buildDailyConsumption(u.consumptions)]));
    const types = new Map<HardTypeEnum, { proposed_price: number | null; trend: number }>();
    for (const type of Object.values(HardTypeEnum)) {
      const ofType = all.filter((u) => u.hard_type === type);
      types.set(type, {
        proposed_price: proposedPrice(
          ofType.map((u) => ({ lines: u.lines, daily: dailies.get(u.id) as Map<number, number> })),
          today,
        ),
        trend: consumptionTrend(
          ofType.map((u) => dailies.get(u.id) as Map<number, number>),
          today,
        ),
      });
    }

    // Tipo del tab per capitolo: il suo o quello delle sue utenze.
    const typesOfChapter = new Map<number, HardTypeEnum[]>();
    for (const u of all) {
      if (u.chapter_id === null || !u.hard_type) continue;
      const list = typesOfChapter.get(u.chapter_id) ?? [];
      list.push(u.hard_type);
      typesOfChapter.set(u.chapter_id, list);
    }
    const tabOfChapter = new Map<number, ForecastTab>();
    for (const ch of chapters.values()) {
      const t = chapterType(ch.hard_type, typesOfChapter.get(ch.id) ?? []);
      if (t) tabOfChapter.set(ch.id, t);
    }
    // Capitoli con canone senza natura né utenze: tipo dalle utenze dei
    // contratti dei loro impegni (solo questi, non ogni capitolo con impegni).
    if ([...fees.keys()].some((id) => !tabOfChapter.has(id))) {
      const contractTypes = new Map<number, HardTypeEnum[]>();
      for (const r of await q.chapterContractTypes(this.m)) {
        const id = Number(r.chapter_id);
        const list = contractTypes.get(id) ?? [];
        list.push(r.hard_type as HardTypeEnum);
        contractTypes.set(id, list);
      }
      for (const id of fees.keys()) {
        if (tabOfChapter.has(id)) continue;
        const t = chapterType(null, contractTypes.get(id) ?? []);
        if (t) tabOfChapter.set(id, t);
      }
    }

    const utilities: UtilityForecast[] = all.map((u) => {
      const type = u.hard_type ? types.get(u.hard_type) : undefined;
      const manual = u.hard_type ? (settings.get(u.hard_type)?.unit_price ?? null) : null;
      const daily = dailies.get(u.id) as Map<number, number>;
      const own = proposedPrice([{ lines: u.lines, daily }], today);
      const price = manual ?? own ?? type?.proposed_price ?? null;
      const fee = u.chapter_id !== null ? fees.get(u.chapter_id) : undefined;
      const inFee =
        !!fee &&
        !fee.ended &&
        !u.lines.some(
          (l) => toDay(l.period_end ?? l.period_start ?? l.invoice_date) > today - FEE_WINDOW_DAYS,
        );
      const ys = utilityYears(u, {
        today,
        years,
        trend: type?.trend ?? 1,
        price,
        daily,
        nextIncreasePct: u.hard_type ? (settings.get(u.hard_type)?.increase_pct ?? 0) : 0,
        inFee,
      });
      const tab =
        u.chapter_id !== null && chapters.has(u.chapter_id)
          ? (tabOfChapter.get(u.chapter_id) ?? null)
          : u.hard_type;
      return {
        id: u.id,
        utility_code: u.utility_code,
        hard_type: u.hard_type,
        chapter_id: u.chapter_id !== null && chapters.has(u.chapter_id) ? u.chapter_id : null,
        tab,
        source: ys[0]?.source ?? 'none',
        unit_price: ys[0]?.source === 'bills' ? null : price,
        years: ys,
      };
    });

    const rows: Computation['rows'] = [];
    for (const tab of TAB_ORDER) {
      const ofTab = utilities.filter((u) => u.tab === tab);
      for (const r of aggregate(ofTab.map((u) => ({ chapter_id: u.chapter_id, years: u.years })))) {
        rows.push({ ...r, tab });
      }
    }
    return {
      computed_at: new Date(),
      today,
      year,
      chapters,
      tabOfChapter,
      utilities,
      rows: withFees(withEmptyChapters(rows, tabOfChapter, [year, year + 1]), fees, year),
      types,
      settings,
      fees,
    };
  }

  private async loadUtilities(
    utilityRows: Row[],
    since: string,
    cutoff: string,
  ): Promise<FcUtility[]> {
    const out: FcUtility[] = [];
    for (let i = 0; i < utilityRows.length; i += BATCH) {
      const chunk = utilityRows.slice(i, i + BATCH);
      const ids = chunk.map((u) => Number(u.id));
      const [lines, consumptions, events] = await Promise.all([
        q.lines(this.m, ids, since, cutoff),
        q.consumptions(this.m, ids, cutoff),
        q.events(this.m, ids),
      ]);
      const group = (rows: Row[]): Map<number, Row[]> => {
        const map = new Map<number, Row[]>();
        for (const r of rows) {
          const key = Number(r.utility_id);
          const list = map.get(key);
          if (list) list.push(r);
          else map.set(key, [r]);
        }
        return map;
      };
      const linesBy = group(lines);
      const consumptionsBy = group(consumptions);
      const eventsBy = group(events);
      for (const u of chunk) {
        const id = Number(u.id);
        out.push({
          id,
          utility_code: (u.utility_code as string | null) ?? null,
          hard_type: (u.hard_type as HardTypeEnum | null) ?? null,
          chapter_id: num(u.chapter_id),
          estimated_annual_consumption: num(u.estimated_annual_consumption),
          lines: (linesBy.get(id) ?? []).map((l): StatsLine => ({
            amount: Number(l.amount),
            period_start: (l.period_start as string | null) ?? null,
            period_end: (l.period_end as string | null) ?? null,
            invoice_date: l.invoice_date as string,
          })),
          consumptions: (consumptionsBy.get(id) ?? []) as unknown as ConsumptionRecord[],
          events: (eventsBy.get(id) ?? []).map(
            (e) =>
              ({
                ...e,
                id: Number(e.id),
                third_party_id_fk: num(e.third_party_id_fk),
                date_unknown: bool(e.date_unknown),
                deleted: bool(e.deleted),
                utilizer_grant_id_fk: num(e.utilizer_grant_id_fk),
                create_date: String(e.create_date),
              }) as unknown as SupplyEventLike,
          ),
        });
      }
    }
    return out;
  }

  // Sostituzione in blocco in una transazione: la cache non resta mai vuota.
  private async writeCache(c: Computation): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.createQueryBuilder().delete().from(ChapterForecast).execute();
      const values = c.rows.map((r) => ({
        budget_chapter_id_fk: r.chapter_id,
        hard_type: r.tab,
        fiscal_year: r.year,
        utilities: r.utilities,
        billed: r.billed,
        expected: r.expected,
        coverage: r.coverage,
        fee_billed: r.fee_billed,
        fee_expected: r.fee_expected,
        has_fee: r.has_fee ? 1 : 0,
        computed_at: c.computed_at,
      }));
      for (let i = 0; i < values.length; i += 500) {
        await manager.insert(ChapterForecast, values.slice(i, i + 500));
      }
    });
  }

  // Vista di un tab: anno in corso e anno dopo, ognuno con frase, passi e righe.
  private async view(c: Computation, tab: ForecastTab): Promise<TypeView> {
    const { year } = c;
    const [summaryNow, summaryNext, commitmentRows, elsewhere] = await Promise.all([
      chaptersYearSummary(this.m, year),
      chaptersYearSummary(this.m, year + 1),
      q.commitments(this.m, year),
      utilitiesPaidOnOtherChapters(this.m, fromDay(c.today - 365)),
    ]);
    const now = new Map<number, ChapterYearSummary>(
      summaryNow.map((s) => [s.budget_chapter_id, s]),
    );
    const next = new Map<number, ChapterYearSummary>(
      summaryNext.map((s) => [s.budget_chapter_id, s]),
    );
    const chapterOfUtility = new Map(c.utilities.map((u) => [u.id, u.chapter_id]));
    const elsewhereBy = new Map<number, number>();
    for (const e of elsewhere) {
      const ch = chapterOfUtility.get(Number(e.id));
      if (ch === null || ch === undefined) continue;
      elsewhereBy.set(ch, (elsewhereBy.get(ch) ?? 0) + Number(e.amount));
    }

    const chapterIds = [...c.tabOfChapter.entries()].filter(([, t]) => t === tab).map(([id]) => id);
    const rowOf = (chapterId: number | null, y: number) =>
      c.rows.find((r) => r.tab === tab && r.chapter_id === chapterId && r.year === y);
    const commitments: FcCommitment[] = commitmentRows
      .filter((r) => chapterIds.includes(Number(r.chapter_id)))
      .map((r) => ({
        id: Number(r.id),
        label: commitmentLabel(
          num(r.commitment_year),
          num(r.commitment_num),
          num(r.commitment_sub),
        ),
        chapter_id: Number(r.chapter_id),
        remaining: round2(Number(r.remaining)),
        supply_linked: bool(r.supply_linked),
      }));

    // Utenze senza capitolo del tipo (mai nei Misti).
    const none = tab === 'MIXED' ? undefined : rowOf(null, year);
    const noneNext = tab === 'MIXED' ? undefined : rowOf(null, year + 1);
    const withoutNow = {
      utilities: none?.utilities ?? 0,
      billed: none?.billed ?? 0,
      to_bill: none?.expected ?? 0,
    };
    const withoutNext = {
      utilities: noneNext?.utilities ?? 0,
      need: round2((noneNext?.billed ?? 0) + (noneNext?.expected ?? 0)),
    };

    const base = chapterIds.map((id) => {
      const r = rowOf(id, year);
      const s = now.get(id);
      return {
        id,
        r,
        s,
        remaining: round2(s?.remaining ?? 0),
        to_commit: s?.available ?? null,
        to_bill: r?.expected ?? 0,
      };
    });
    const inputs: FcBalanceInput[] = base.map((b) => ({
      chapter_id: b.id,
      expected: b.to_bill,
      remaining: b.remaining,
      to_commit: b.to_commit,
      commitments: commitments.filter((k) => k.chapter_id === b.id),
      has_fee: c.fees.get(b.id)?.ended === false,
    }));
    // Misti: niente spostamenti tra capitoli, ognuno per conto suo.
    const plan =
      tab === 'MIXED'
        ? mergePlans(inputs.map((i) => currentYearPlan([i])))
        : currentYearPlan(inputs, withoutNow.to_bill);

    const outcomeOf = (id: number): CurrentOutcome => {
      const a = plan.actions.find((x) => x.chapter_id === id);
      if (!a) return 'ok';
      if (a.variation > 0) return 'variation';
      if (a.moves_in.length) return 'receive';
      return a.commit > 0 ? 'commit' : 'ok';
    };
    const feeView = (id: number): ChapterFeeView | null => {
      const f = c.fees.get(id);
      return f
        ? {
            billed: f.billed,
            expected: f.expected,
            annual: f.annual,
            manual: f.manual,
            ended: f.ended,
            increase_pct: f.increase_pct,
          }
        : null;
    };

    const currentRows: CurrentRow[] = base.map((b) => {
      const info = c.chapters.get(b.id) as ChapterInfo;
      const coverage = b.r?.coverage ?? 0;
      const billed = b.r?.billed ?? 0;
      return {
        chapter_id: b.id,
        label: info.label,
        destination: info.destination,
        utilities: b.r?.utilities ?? 0,
        billed,
        to_bill: b.to_bill,
        total: round2(billed + b.to_bill),
        committed: round2(b.s?.committed ?? 0),
        remaining: b.remaining,
        to_commit: b.to_commit,
        difference: round2(b.remaining + Math.max(b.to_commit ?? 0, 0) - b.to_bill),
        outcome: outcomeOf(b.id),
        fee: feeView(b.id),
        non_supply_remaining: round2(
          commitments
            .filter((k) => k.chapter_id === b.id && !k.supply_linked)
            .reduce((t, k) => t + Math.max(k.remaining, 0), 0),
        ),
        paid_elsewhere: round2(elsewhereBy.get(b.id) ?? 0),
        coverage,
        alert: alertOf(round2(b.to_bill - b.remaining), Math.max(b.remaining, 0), coverage),
      };
    });

    const setting = tab === 'MIXED' ? undefined : c.settings.get(tab);
    // Aumento già dentro le righe dell'anno dopo (utilityYears e canoni).
    const nextRows: NextRow[] = chapterIds.map((id) => {
      const info = c.chapters.get(id) as ChapterInfo;
      const cur = rowOf(id, year);
      const r = rowOf(id, year + 1);
      const initial = next.get(id)?.initial_budget ?? null;
      const adjusted = now.get(id)?.adjusted_budget ?? null;
      const budget = initial ?? adjusted;
      const need = round2((r?.billed ?? 0) + (r?.expected ?? 0));
      const fee = c.fees.get(id);
      return {
        chapter_id: id,
        label: info.label,
        destination: info.destination,
        current_total: round2((cur?.billed ?? 0) + (cur?.expected ?? 0)),
        usage_increase_pct: tab === 'MIXED' ? null : (setting?.increase_pct ?? 0),
        fee_increase_pct: fee && !fee.ended ? (fee.increase_pct ?? 0) : null,
        has_fee: !!fee && !fee.ended,
        need,
        budget,
        budget_source: initial !== null ? 'initial' : adjusted !== null ? 'adjusted' : null,
        difference: budget === null ? null : round2(budget - need),
      };
    });
    const planInputs = nextRows.map((r) => ({
      chapter_id: r.chapter_id,
      expected: r.need,
      budget: r.budget,
    }));
    const nextPlan =
      tab === 'MIXED'
        ? mergeNext(planInputs.map((i) => nextYearPlan([i], 0)))
        : nextYearPlan(planInputs, 0);

    const type = tab === 'MIXED' ? undefined : c.types.get(tab);
    return {
      hard_type: tab,
      computed_at: c.computed_at.toISOString(),
      year,
      setting: {
        proposed_price: type?.proposed_price ?? null,
        unit_price: setting?.unit_price ?? null,
        increase_pct: setting?.increase_pct ?? null,
        trend: type?.trend ?? null,
      },
      current: {
        headline: currentHeadline(currentRows, withoutNow, plan),
        steps: currentSteps(plan, withoutNow),
        rows: currentRows,
        commitments: commitments.map((k) => ({
          id: k.id,
          label: k.label,
          chapter_id: k.chapter_id,
        })),
        without_chapter: withoutNow,
      },
      next: {
        headline: nextHeadline(nextRows, withoutNext, nextPlan),
        steps: nextSteps(nextPlan, withoutNext),
        rows: nextRows,
        without_chapter: withoutNext,
      },
    };
  }
}

function mergePlans(plans: FcCurrentPlan[]): FcCurrentPlan {
  const totals = { commit: 0, move: 0, move_from_commitments: 0, variation: 0 };
  for (const p of plans) {
    totals.commit += p.totals.commit;
    totals.move += p.totals.move;
    totals.move_from_commitments += p.totals.move_from_commitments;
    totals.variation += p.totals.variation;
  }
  return {
    balance: round2(plans.reduce((s, p) => s + p.balance, 0)),
    status: totals.variation > 0 ? 'short' : 'ok',
    actions: plans.flatMap((p) => p.actions),
    totals: {
      commit: round2(totals.commit),
      move: round2(totals.move),
      move_from_commitments: round2(totals.move_from_commitments),
      variation: round2(totals.variation),
      assign: 0,
    },
  };
}

function mergeNext(plans: FcNextPlan[]): FcNextPlan {
  const extra = round2(plans.reduce((s, p) => s + p.extra, 0));
  return {
    balance: round2(plans.reduce((s, p) => s + p.balance, 0)),
    status: extra > 0 ? 'short' : 'ok',
    moves: [],
    extra,
    free: round2(plans.reduce((s, p) => s + p.free, 0)),
    extras: plans.flatMap((p) => p.extras),
  };
}
