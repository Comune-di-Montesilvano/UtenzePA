import { Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { InvoiceLine } from '@apis/invoices/entity/invoice-line.entity';
import { UtilityConsumption } from '@apis/utility-consumptions/entity/utility-consumption.entity';
import {
  ConsumptionKind,
  ConsumptionSource,
} from '@apis/utility-consumptions/enum/consumption-kind.enum';
import { InvoiceImportIssue } from './entity/invoice-import-issue.entity';
import { ImportIssueType } from './enum/import-issue-type.enum';
import type { MatchIssue } from './invoice-matcher.service';
import type { ExtractedReading } from './pattern/pattern-rules';
import * as q from './consumption-linker.queries';

// Totalizzatori di fascia della lettura (null = monoraria: azzera quelli di una lettura precedente).
const readingBands = (r: ExtractedReading) => ({
  consumption_f1: r.bands?.f1 ?? null,
  consumption_f2: r.bands?.f2 ?? null,
  consumption_f3: r.bands?.f3 ?? null,
  meter_constant: r.constant ?? null,
});

const day = (value: unknown) =>
  value instanceof Date
    ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
    : String(value);

// Consumi uguali a meno di arrotondamenti (mezza unità o 1 %).
export function sameConsumption(stored: string | number | null, value: number): boolean {
  if (stored === null) return false;
  const a = Number(stored);
  return Math.abs(a - value) <= Math.max(0.5, Math.max(Math.abs(a), Math.abs(value)) * 0.01);
}

// Lettura molto più bassa della precedente (meno di un decimo): contatore
// sostituito senza matricola nuova in fattura, la serie riparte.
export const METER_RESTART_SHARE = 0.1;
export function isMeterRestart(value: number, previous: number): boolean {
  return value < previous * METER_RESTART_SHARE;
}

const differentIssue = (
  lineIndex: number,
  start: string,
  end: string,
  value: number,
  id: number,
  stored: string | null,
): MatchIssue => ({
  type: ImportIssueType.PERIOD_COVERED,
  lineIndex,
  detail: `Periodo ${start} – ${end}: consumo in fattura ${value}, nella rilevazione ${id} ${stored === null ? 'assente' : Number(stored)}. Controlla quale è giusto.`,
});

// Consumo per fascia letto in fattura, da scrivere sulla rilevazione.
export interface ConsumptionBands {
  consumption_f1: number | null;
  consumption_f2: number | null;
  consumption_f3: number | null;
}

/**
 * Consumi della fattura nel tab Consumi: una rilevazione di periodo (origine
 * fattura) per utenza e periodo, collegata alle righe. Mai doppioni: una
 * rilevazione da fattura scollegata sullo stesso periodo si adotta, un
 * periodo già coperto da altre rilevazioni diventa una segnalazione.
 */
@Injectable()
export class ConsumptionLinker {
  async link(
    manager: EntityManager,
    invoiceId: number,
    userId: number,
    previousIds: number[],
    meters: Map<number, string> = new Map(),
    // Utenze col consumo stimato dal fornitore in questa fattura.
    estimated: Set<number> = new Set(),
    // Consumi per fascia letti in fattura, per utenza.
    bands: Map<number, ConsumptionBands> = new Map(),
    // Letture del contatore lette in fattura, per utenza.
    readings: Map<number, ExtractedReading[]> = new Map(),
  ): Promise<{ issues: MatchIssue[]; utilityIds: number[] }> {
    const lines = await manager.find(InvoiceLine, {
      where: { invoice_id_fk: invoiceId },
      order: { id: 'ASC' },
    });
    const owned = previousIds.length ? await q.owned(manager, previousIds) : [];
    const utilityIds = new Set<number>(owned.map((o) => Number(o.utility_id_fk)));
    const used = new Set<number>();
    const issues: MatchIssue[] = [];

    const groups = new Map<string, { index: number; lines: InvoiceLine[] }>();
    lines.forEach((l, index) => {
      if (l.consumption === null || !l.utility_id_fk || !l.period_start || !l.period_end) return;
      const key = `${l.utility_id_fk}|${day(l.period_start)}|${day(l.period_end)}`;
      const group = groups.get(key) ?? { index, lines: [] };
      group.lines.push(l);
      groups.set(key, group);
    });

    for (const group of groups.values()) {
      const first = group.lines[0];
      const utilityId = first.utility_id_fk!;
      const start = day(first.period_start);
      const end = day(first.period_end);
      const value =
        Math.round(group.lines.reduce((sum, l) => sum + Number(l.consumption), 0) * 1000) / 1000;

      const mine = owned.find(
        (o) =>
          Number(o.utility_id_fk) === utilityId &&
          day(o.period_start) === start &&
          day(o.period_end) === end &&
          !used.has(o.id),
      );
      // Rilevazione di un'altra fonte già usata da questa fattura: resta collegata
      // finché il consumo coincide, il suo valore non si tocca.
      if (mine && mine.source !== ConsumptionSource.INVOICE) {
        used.add(mine.id);
        if (!sameConsumption(mine.consumption, value)) {
          issues.push(differentIssue(group.index, start, end, value, mine.id, mine.consumption));
          continue;
        }
        utilityIds.add(utilityId);
        await this.linkLines(manager, group.lines, mine.id);
        continue;
      }
      let consumptionId = mine?.id ?? null;
      if (consumptionId === null) {
        consumptionId = await q.adoptable(manager, utilityId, start, end);
      }
      if (consumptionId === null) {
        const shared = await q.sharable(manager, utilityId, start, end, invoiceId);
        if (shared) {
          if (!sameConsumption(shared.consumption, value)) {
            issues.push(
              differentIssue(group.index, start, end, value, shared.id, shared.consumption),
            );
            continue;
          }
          used.add(shared.id);
          utilityIds.add(utilityId);
          await this.linkLines(manager, group.lines, shared.id);
          continue;
        }
        // Le proprie rilevazioni non ancora riusate in questo giro non coprono; quelle riusate sì.
        const pending = previousIds.filter((id) => !used.has(id));
        const exclude = pending.length ? pending : [0];
        const covering = await q.covering(manager, utilityId, start, end, exclude);
        if (covering) {
          issues.push({
            type: ImportIssueType.PERIOD_COVERED,
            lineIndex: group.index,
            detail: `Periodo ${start} – ${end} già coperto dalla rilevazione ${covering.id} (${day(covering.period_start)} – ${day(covering.period_end)})`,
          });
          continue;
        }
        const saved = await manager.save(UtilityConsumption, {
          utility_id_fk: utilityId,
          kind: ConsumptionKind.PERIOD,
          source: ConsumptionSource.INVOICE,
          period_start: start,
          period_end: end,
          consumption: value,
          ...(bands.get(utilityId) ?? {}),
          is_estimated: estimated.has(utilityId),
          meter_number: meters.get(utilityId) ?? null,
          created_by_user_id: userId,
          updated_by_user_id: userId,
        });
        consumptionId = saved.id;
      } else {
        // Il flag stimata impostato dall'utente resta; la fattura può solo accenderlo.
        await manager.update(UtilityConsumption, consumptionId, {
          consumption: value,
          ...(bands.get(utilityId) ?? {}),
          deleted: false,
          ...(estimated.has(utilityId) ? { is_estimated: true } : {}),
          ...(meters.has(utilityId) ? { meter_number: meters.get(utilityId) } : {}),
        });
      }
      used.add(consumptionId);
      utilityIds.add(utilityId);
      await this.linkLines(manager, group.lines, consumptionId);
    }

    const leftovers = owned.map((o) => o.id).filter((id) => !used.has(id));
    if (leftovers.length) {
      await manager.update(
        UtilityConsumption,
        { id: In(leftovers), source: ConsumptionSource.INVOICE },
        { deleted: true },
      );
    }
    const linked = await this.linkReadings(manager, invoiceId, userId, readings, meters);
    for (const id of linked.utilityIds) utilityIds.add(id);
    issues.push(...linked.issues);
    return { issues, utilityIds: [...utilityIds] };
  }

  /**
   * Letture della fattura come rilevazioni a data, collegate alla fattura. Una
   * lettura alla stessa data c'è già (es. la finale della fattura precedente):
   * non si duplica, ma una stima diventa reale. Le proprie letture non più in
   * fattura si tolgono. Una lettura più bassa della precedente reale sullo stesso
   * contatore (dalla data dei dati completi) non si importa: diventa una segnalazione.
   */
  private async linkReadings(
    manager: EntityManager,
    invoiceId: number,
    userId: number,
    readings: Map<number, ExtractedReading[]>,
    meters: Map<number, string>,
  ): Promise<{ utilityIds: number[]; issues: MatchIssue[] }> {
    const own = await q.ownReadings(manager, invoiceId);
    const utilityIds = new Set<number>(own.map((o) => Number(o.utility_id_fk)));
    const kept = new Set<number>();
    const issues: MatchIssue[] = [];
    for (const [utilityId, list] of readings) {
      for (const r of [...list].sort((a, b) => a.date.localeCompare(b.date))) {
        const previous = await q.previousReading(manager, utilityId, r.date);
        const meter = meters.get(utilityId);
        // Cambio contatore (matricola diversa, o lettura che riparte da quasi zero):
        // la serie riparte, non è un errore.
        const sameMeter = !previous?.meter_number || !meter || previous.meter_number === meter;
        const before = Number(previous?.reading_value);
        if (previous && sameMeter && r.value < before && !isMeterRestart(r.value, before)) {
          issues.push({
            type: ImportIssueType.READING_DECREASING,
            lineIndex: null,
            detail: `Lettura ${r.value} del ${r.date} più bassa della precedente ${Number(previous.reading_value)} del ${day(previous.reading_date)}: non importata`,
            utilityId,
            value: String(r.value),
          });
          continue;
        }
        const existing = await q.readingOn(manager, utilityId, r.date);
        if (existing) {
          const mine = Number(existing.invoice_id_fk) === invoiceId;
          if (mine || (Number(existing.is_estimated) && !r.estimated)) {
            await manager.update(UtilityConsumption, existing.id, {
              reading_value: r.value,
              is_estimated: r.estimated,
              ...readingBands(r),
              ...(meters.has(utilityId) ? { meter_number: meters.get(utilityId) } : {}),
            });
            utilityIds.add(utilityId);
          } else if (r.constant && existing.meter_constant == null) {
            // Lettura reale di un'altra fattura senza costante: si completa (valore invariato).
            await manager.update(UtilityConsumption, existing.id, { meter_constant: r.constant });
            utilityIds.add(utilityId);
          }
          if (mine) kept.add(Number(existing.id));
          continue;
        }
        const saved = await manager.save(UtilityConsumption, {
          utility_id_fk: utilityId,
          kind: ConsumptionKind.READING,
          source: ConsumptionSource.INVOICE,
          reading_date: r.date,
          reading_value: r.value,
          is_estimated: r.estimated,
          ...readingBands(r),
          meter_number: meters.get(utilityId) ?? null,
          invoice_id_fk: invoiceId,
          created_by_user_id: userId,
          updated_by_user_id: userId,
        });
        kept.add(saved.id);
        utilityIds.add(utilityId);
      }
    }
    const leftovers = own.map((o) => Number(o.id)).filter((id) => !kept.has(id));
    if (leftovers.length) {
      await manager.update(UtilityConsumption, { id: In(leftovers) }, { deleted: true });
    }
    return { utilityIds: [...utilityIds], issues };
  }

  // Righe modificate a mano: la rilevazione segue la riga con stessa utenza e
  // periodo (consumo aggiornato), quelle senza più una riga si tolgono.
  async follow(
    manager: EntityManager,
    invoiceId: number,
    previous: InvoiceLine[],
  ): Promise<number[]> {
    const key = (l: InvoiceLine) =>
      `${l.utility_id_fk}|${day(l.period_start)}|${day(l.period_end)}`;
    const linked = new Map<string, number>();
    const utilityIds = new Set<number>();
    for (const l of previous) {
      if (!l.consumption_id_fk || !l.utility_id_fk || !l.period_start || !l.period_end) continue;
      linked.set(key(l), l.consumption_id_fk);
      utilityIds.add(Number(l.utility_id_fk));
    }
    if (!linked.size) return [];

    const lines = await manager.find(InvoiceLine, { where: { invoice_id_fk: invoiceId } });
    const groups = new Map<number, InvoiceLine[]>();
    for (const l of lines) {
      if (l.consumption === null || !l.utility_id_fk || !l.period_start || !l.period_end) continue;
      const id = linked.get(key(l));
      if (id) groups.set(id, [...(groups.get(id) ?? []), l]);
    }
    for (const [id, group] of groups) {
      await manager.update(
        InvoiceLine,
        { id: In(group.map((l) => l.id)) },
        { consumption_id_fk: id },
      );
      const value =
        Math.round(group.reduce((sum, l) => sum + Number(l.consumption), 0) * 1000) / 1000;
      // Una rilevazione di un'altra fonte (portale, a mano) non la cambia la fattura.
      await manager.update(
        UtilityConsumption,
        { id, source: ConsumptionSource.INVOICE },
        { consumption: value },
      );
    }
    const leftovers = [...new Set(linked.values())].filter((id) => !groups.has(id));
    if (leftovers.length) {
      await manager.update(
        UtilityConsumption,
        { id: In(leftovers), source: ConsumptionSource.INVOICE },
        { deleted: true },
      );
    }
    return [...utilityIds];
  }

  private linkLines(manager: EntityManager, lines: InvoiceLine[], consumptionId: number) {
    return manager.update(
      InvoiceLine,
      { id: In(lines.map((l) => l.id)) },
      { consumption_id_fk: consumptionId },
    );
  }

  /**
   * Segnalazioni «periodo già coperto» delle versioni precedenti: se la
   * rilevazione dell'altra fonte ha lo stesso periodo e lo stesso consumo, le
   * righe la usano e la segnalazione sparisce. Non serve la PEC (le righe sono
   * già in UtenzePA). Restituisce le utenze toccate.
   */
  async adoptCovered(manager: EntityManager): Promise<number[]> {
    const rows = await q.coveredIssues(manager);
    const utilityIds = new Set<number>();
    const byInvoice = new Map<number, InvoiceLine[]>();
    for (const issue of rows) {
      const invoiceId = Number(issue.invoice_id_fk);
      if (!byInvoice.has(invoiceId)) {
        byInvoice.set(
          invoiceId,
          await manager.find(InvoiceLine, {
            where: { invoice_id_fk: invoiceId },
            order: { id: 'ASC' },
          }),
        );
      }
      const lines = byInvoice.get(invoiceId)!;
      const first = lines[Number(issue.line_index)];
      if (!first?.utility_id_fk || !first.period_start || !first.period_end) continue;
      const start = day(first.period_start);
      const end = day(first.period_end);
      const group = lines.filter(
        (l) =>
          l.consumption !== null &&
          l.utility_id_fk === first.utility_id_fk &&
          day(l.period_start) === start &&
          day(l.period_end) === end,
      );
      if (!group.length || group.some((l) => l.consumption_id_fk)) continue;
      const value =
        Math.round(group.reduce((sum, l) => sum + Number(l.consumption), 0) * 1000) / 1000;
      const shared = await q.sharable(manager, first.utility_id_fk, start, end, invoiceId);
      if (!shared || !sameConsumption(shared.consumption, value)) continue;
      await this.linkLines(manager, group, shared.id);
      await manager.delete(InvoiceImportIssue, { id: issue.id });
      utilityIds.add(Number(first.utility_id_fk));
    }
    return [...utilityIds];
  }

  // Fattura rifiutata: nessun effetto sui consumi.
  async unlink(manager: EntityManager, invoiceId: number): Promise<number[]> {
    const rows = await q.linkedToLines(manager, invoiceId);
    if (rows.length) {
      await manager.update(
        UtilityConsumption,
        { id: In(rows.map((r) => r.id)), source: ConsumptionSource.INVOICE },
        { deleted: true },
      );
    }
    await manager.update(InvoiceLine, { invoice_id_fk: invoiceId }, { consumption_id_fk: null });
    const readings = await q.ownReadings(manager, invoiceId);
    if (readings.length) {
      await manager.update(
        UtilityConsumption,
        { id: In(readings.map((r) => r.id)) },
        { deleted: true },
      );
    }
    return [...new Set([...rows, ...readings].map((r) => Number(r.utility_id_fk)))];
  }
}
