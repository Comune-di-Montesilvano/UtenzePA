import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UtilitySupplyEvent } from '@apis/utility-supply/entity/utility-supply-event.entity';
import { toEventLike } from '@apis/utility-supply/supply-reconcile.service';
import { activeIntervals, inChargeIntervals } from '@apis/utility-supply/supply-state';
import { BaseService } from '@apis/shared/base.service';
import { AuditAction } from '@apis/audit-log/entity/audit-log.entity';
import { Utility } from '@apis/utility/entity/utility.entity';
import { findMeterConflict } from '@apis/utility/meter-number.helper';
import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import { UtilityConsumption } from './entity/utility-consumption.entity';
import { CreateUtilityConsumptionDto } from './dto/create-utility-consumption.dto';
import { UpdateUtilityConsumptionDto } from './dto/update-utility-consumption.dto';
import { ConsumptionRecalcService } from './consumption-recalc.service';
import { ConsumptionKind } from './enum/consumption-kind.enum';
import { EstimateSource } from './enum/estimate-source.enum';
import { CONSUMPTION_UNIT } from './consumption-unit';
import {
  buildDailyBands,
  buildDailyConsumption,
  computeActual,
  computeMonthlySeries,
  currentMeterReading,
  dataGaps,
  ConsumptionRecord,
  manualValidUntil,
  MonthlyPoint,
  normalizeByKind,
  normalizeMeter,
  readingDeltas,
  supersededIds,
  todayDay,
  validateBands,
  validateConsumption,
} from './consumption-calculator';

// superseded = stima che non conta più: è arrivato il dato reale.
export type UtilityConsumptionRow = UtilityConsumption & {
  computed_consumption: number | null;
  superseded: boolean;
};

export interface UtilityConsumptionSummary {
  unit: string | null;
  // Matricola attuale: può essere cambiata da una lettura con contatore
  // nuovo, il dialog utenza la riallinea nel form.
  meter_number: string | null;
  actual_consumption: number;
  coverage_days: number;
  // Finestra dei 12 mesi (fino all'ultimo dato dell'ultimo anno) e periodi
  // senza dati tra il primo e l'ultimo dato.
  window_start: string;
  window_end: string;
  gaps: { start: string; end: string }[];
  estimated_annual_consumption: number;
  estimated_source: EstimateSource;
  estimated_valid_until: string | null;
  estimated_set_at: string | null;
  monthly: MonthlyPoint[];
}

const toNumber = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
// Intervallo che non contiene nessun giorno reale dei dati.
const NEVER_DAY = '9999-12-31';

// Fasce e penale reattiva esistono solo per le utenze elettriche.
const isElectric = (u: Utility): boolean => u.utilityType?.hard_type === HardTypeEnum.LIGHT;

const toLocalIsoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

@Injectable()
export class UtilityConsumptionsService extends BaseService<
  UtilityConsumption,
  CreateUtilityConsumptionDto,
  UpdateUtilityConsumptionDto
> {
  protected readonly entityName = 'utility_consumptions';
  protected readonly relations = ['created_by', 'updated_by'];

  constructor(
    @InjectRepository(UtilityConsumption)
    protected readonly repo: Repository<UtilityConsumption>,
    @InjectRepository(Utility)
    private readonly utilityRepo: Repository<Utility>,
    private readonly recalc: ConsumptionRecalcService,
    @InjectRepository(UtilitySupplyEvent)
    private readonly eventRepo: Repository<UtilitySupplyEvent>,
  ) {
    super();
  }

  async findByUtility(utilityId: number): Promise<UtilityConsumptionRow[]> {
    const rows = await this.repo.find({ where: { utility_id_fk: utilityId, deleted: false } });
    const deltas = readingDeltas(rows);
    const superseded = supersededIds(rows);
    const sortKey = (r: UtilityConsumption) => r.reading_date ?? r.period_end ?? '';
    return rows
      .map((r) => ({
        ...r,
        reading_value: toNumber(r.reading_value),
        meter_constant: toNumber(r.meter_constant),
        consumption: toNumber(r.consumption),
        consumption_f0: toNumber(r.consumption_f0),
        consumption_f1: toNumber(r.consumption_f1),
        consumption_f2: toNumber(r.consumption_f2),
        consumption_f3: toNumber(r.consumption_f3),
        is_estimated: !!r.is_estimated,
        superseded: superseded.has(r.id),
        computed_consumption: superseded.has(r.id)
          ? null
          : r.kind === ConsumptionKind.PERIOD
            ? toNumber(r.consumption)
            : (deltas.get(r.id) ?? null),
      }))
      .sort((a, b) => sortKey(b).localeCompare(sortKey(a)) || b.id - a.id);
  }

  async getSummary(utilityId: number): Promise<UtilityConsumptionSummary> {
    const utility = await this.loadUtility(utilityId);
    const records = await this.repo.find({ where: { utility_id_fk: utilityId, deleted: false } });
    const setAt = utility.estimated_consumption_set_at
      ? new Date(utility.estimated_consumption_set_at)
      : null;
    const daily = buildDailyConsumption(records);
    const today = todayDay();
    // Periodi in carico al Comune dallo storico: i giorni da cessata e quelli
    // di voltura (le bollette vanno al terzo) non sono buchi.
    const events = await this.eventRepo.find({
      where: { utility_id_fk: utilityId, deleted: false },
    });
    const likes = events.map(toEventLike);
    let intervals = inChargeIntervals(likes);
    // Volturata per tutto il periodo attivo: nessun giorno è del Comune
    // (un elenco vuoto per dataGaps vorrebbe dire «sempre attiva»).
    if (!intervals.length && activeIntervals(likes).length) {
      intervals = [{ start: NEVER_DAY, end: NEVER_DAY }];
    }
    // Effettivo dallo storico, non dal valore persistito: stesso calcolo del
    // ricalcolo, coerente con finestra e buchi anche prima del ricalcolo notturno.
    const actual = computeActual(daily, today);
    return {
      unit: CONSUMPTION_UNIT[utility.utilityType?.hard_type] ?? null,
      meter_number: utility.meter_number ?? null,
      actual_consumption: actual.actual,
      coverage_days: actual.coverageDays,
      window_start: actual.windowStart,
      window_end: actual.windowEnd,
      gaps: dataGaps(daily, today, intervals),
      estimated_annual_consumption: Number(utility.estimated_annual_consumption ?? 0),
      estimated_source: utility.estimated_consumption_source,
      estimated_set_at: setAt ? setAt.toISOString() : null,
      estimated_valid_until:
        utility.estimated_consumption_source === EstimateSource.MANUAL && setAt
          ? toLocalIsoDate(manualValidUntil(setAt))
          : null,
      monthly: computeMonthlySeries(daily, today, buildDailyBands(records)),
    };
  }

  async createForUtility(
    utilityId: number,
    dto: CreateUtilityConsumptionDto,
    userId: number,
  ): Promise<UtilityConsumption> {
    const utility = await this.loadUtility(utilityId);
    const candidate = normalizeByKind(
      dto as ConsumptionRecord & { notes?: string | null },
      isElectric(utility),
    );
    await this.validate(utility, candidate);
    const saved = await super.create({ ...candidate, utility_id_fk: utilityId } as never, userId);
    await this.afterChange(utility, userId);
    return saved;
  }

  async update(
    id: number,
    dto: UpdateUtilityConsumptionDto,
    userId?: number,
  ): Promise<UtilityConsumption> {
    const current = await this.repo.findOne({ where: { id, deleted: false } });
    if (!current) throw new BadRequestException('Rilevazione non trovata');
    const utility = await this.loadUtility(current.utility_id_fk);
    const merged = normalizeByKind(
      { ...current, ...dto } as ConsumptionRecord & { notes?: string | null },
      isElectric(utility),
    );
    await this.validate(utility, { ...merged, id });
    const saved = await super.update(id, merged as never, userId);
    await this.afterChange(utility, userId);
    return saved;
  }

  async remove(id: number, userId: number): Promise<void> {
    const current = await this.repo.findOne({ where: { id, deleted: false } });
    if (!current) throw new BadRequestException('Rilevazione non trovata');
    const utility = await this.loadUtility(current.utility_id_fk);
    await super.remove(id, userId);
    await this.afterChange(utility, userId);
  }

  private async loadUtility(utilityId: number): Promise<Utility> {
    const utility = await this.utilityRepo.findOne({
      where: { id: utilityId, deleted: false },
      relations: { utilityType: true },
    });
    if (!utility) throw new BadRequestException('Utenza non trovata');
    return utility;
  }

  private async validate(utility: Utility, candidate: ConsumptionRecord): Promise<void> {
    if (utility.utilityType?.hard_type === HardTypeEnum.INTERNET) {
      throw new BadRequestException('Le utenze Internet non hanno consumi.');
    }
    const others = await this.repo.find({ where: { utility_id_fk: utility.id, deleted: false } });
    const error = validateConsumption(candidate, others, todayDay());
    if (error) throw new BadRequestException(error);
    const bandError = validateBands(candidate);
    if (bandError) throw new BadRequestException(bandError);
    // Matricola già dell'utenza (attuale o di letture precedenti): nessun
    // check, i duplicati storici tra utenze bloccano solo un cambio matricola.
    const ownMeters = new Set([
      normalizeMeter(utility.meter_number),
      ...others.map((o) => normalizeMeter(o.meter_number)),
    ]);
    if (
      candidate.kind === ConsumptionKind.READING &&
      !ownMeters.has(normalizeMeter(candidate.meter_number))
    ) {
      const conflict = await findMeterConflict(
        this.utilityRepo,
        candidate.meter_number,
        utility.id,
      );
      if (conflict) {
        throw new BadRequestException(
          `Matricola ${candidate.meter_number} già associata all'utenza ${conflict.utility_id}.`,
        );
      }
    }
  }

  // Matricola attuale = quella dell'ultima lettura; poi ricalcolo valori.
  // Una lettura senza matricola (fatture che non la riportano) non dice
  // nulla sul contatore: matricola dell'utenza invariata.
  // Il cambio matricola è un'azione dell'utente: updated_by + riga audit
  // esplicita sull'utenza (lo Storico dell'utenza deve mostrarlo).
  private async afterChange(utility: Utility, userId: number | undefined): Promise<void> {
    const records = await this.repo.find({ where: { utility_id_fk: utility.id, deleted: false } });
    const latest = currentMeterReading(records);
    const latestMeter = normalizeMeter(latest?.meter_number);
    if (latest && latestMeter && latestMeter !== normalizeMeter(utility.meter_number)) {
      const newMeter = (latest.meter_number ?? '').trim();
      await this.utilityRepo.update(utility.id, {
        meter_number: newMeter,
        ...(userId !== undefined && { updated_by_user_id: userId }),
      });
      if (this.auditLogService && userId !== undefined) {
        try {
          await this.auditLogService.record({
            entityName: 'utilities',
            entityId: utility.id,
            action: AuditAction.UPDATE,
            userId,
            fields: [
              {
                fieldName: 'meter_number',
                oldValue: utility.meter_number ?? null,
                newValue: newMeter,
                oldLabel: null,
                newLabel: null,
              },
            ],
          });
        } catch (error) {
          console.error(
            '[UtilityConsumptionsService] Errore registrazione audit cambio matricola',
            error,
          );
        }
      }
    }
    await this.recalc.recalcUtility(utility.id);
  }
}
