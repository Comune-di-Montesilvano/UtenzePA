import { EntityManager, SelectQueryBuilder } from 'typeorm';
import { UtilityConsumption } from '@apis/utility-consumptions/entity/utility-consumption.entity';
import {
  ConsumptionKind,
  ConsumptionSource,
} from '@apis/utility-consumptions/enum/consumption-kind.enum';
import { InvoiceImportIssue } from './entity/invoice-import-issue.entity';
import { ImportIssueType } from './enum/import-issue-type.enum';

// Letture del collegamento tra righe di fattura e rilevazioni dei consumi.
// Valori grezzi (date come le restituisce il driver): li normalizza il linker.

export interface OwnedRow {
  id: number;
  utility_id_fk: number;
  period_start: string;
  period_end: string;
  source: string;
  consumption: string | null;
}

const consumptions = (m: EntityManager, alias = 'c'): SelectQueryBuilder<UtilityConsumption> =>
  m.getRepository(UtilityConsumption).createQueryBuilder(alias);

// Rilevazioni non cancellate tra quelle date.
export function owned(m: EntityManager, ids: number[]): Promise<OwnedRow[]> {
  return consumptions(m)
    .select(['c.id AS id', 'c.utility_id_fk AS utility_id_fk'])
    .addSelect(['c.period_start AS period_start', 'c.period_end AS period_end'])
    .addSelect(['c.source AS source', 'c.consumption AS consumption'])
    .where('c.id IN (:...ids) AND c.deleted = false', { ids })
    .getRawMany();
}

// Rilevazione di periodo da fattura sullo stesso periodo, non collegata a nessuna riga.
export async function adoptable(
  m: EntityManager,
  utilityId: number,
  start: string,
  end: string,
): Promise<number | null> {
  const row: { id: number } | undefined = await consumptions(m)
    .select('c.id', 'id')
    .where('c.utility_id_fk = :utilityId AND c.kind = :period AND c.source = :invoice', {
      utilityId,
      period: ConsumptionKind.PERIOD,
      invoice: ConsumptionSource.INVOICE,
    })
    .andWhere('c.deleted = false AND c.period_start = :start AND c.period_end = :end', {
      start,
      end,
    })
    .andWhere('NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.consumption_id_fk = c.id)')
    .orderBy('c.id')
    .limit(1)
    .getRawOne();
  return row ? Number(row.id) : null;
}

// Rilevazione reale di periodo con lo stesso periodo arrivata da un'altra fonte
// (portale del distributore, inserimento a mano), non collegata alle righe di
// un'altra fattura: se il consumo coincide la riga la usa invece di segnalarla.
export async function sharable(
  m: EntityManager,
  utilityId: number,
  start: string,
  end: string,
  invoiceId: number,
): Promise<{ id: number; consumption: string | null } | null> {
  const row = await consumptions(m)
    .select(['c.id AS id', 'c.consumption AS consumption'])
    .where('c.utility_id_fk = :utilityId AND c.kind = :period AND c.source <> :invoice', {
      utilityId,
      period: ConsumptionKind.PERIOD,
      invoice: ConsumptionSource.INVOICE,
    })
    .andWhere('c.deleted = false AND c.is_estimated = false')
    .andWhere('c.period_start = :start AND c.period_end = :end', { start, end })
    .andWhere(
      'NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.consumption_id_fk = c.id AND l.invoice_id_fk <> :invoiceId)',
      { invoiceId },
    )
    .orderBy('c.id')
    .limit(1)
    .getRawOne();
  return row ? { id: Number(row.id), consumption: row.consumption } : null;
}

// Rilevazione reale di periodo che si sovrappone, tranne quelle escluse. Come il
// calcolo dei consumi: una stima non copre il dato reale della fattura.
export async function covering(
  m: EntityManager,
  utilityId: number,
  start: string,
  end: string,
  exclude: number[],
): Promise<{ id: number; period_start: string; period_end: string } | null> {
  const row = await consumptions(m)
    .select(['c.id AS id', 'c.period_start AS period_start', 'c.period_end AS period_end'])
    .where('c.utility_id_fk = :utilityId AND c.kind = :period', {
      utilityId,
      period: ConsumptionKind.PERIOD,
    })
    .andWhere('c.deleted = false AND c.is_estimated = false')
    .andWhere('c.period_start <= :end AND c.period_end >= :start', { start, end })
    .andWhere('c.id NOT IN (:...exclude)', { exclude })
    .orderBy('c.id')
    .limit(1)
    .getRawOne();
  return row ?? null;
}

// Segnalazioni «periodo già coperto» su fatture importate e ancora seguite dall'import.
export function coveredIssues(
  m: EntityManager,
): Promise<{ id: number; invoice_id_fk: number; line_index: number }[]> {
  return m
    .getRepository(InvoiceImportIssue)
    .createQueryBuilder('ii')
    .innerJoin('invoices', 'i', 'i.id = ii.invoice_id_fk')
    .select(['ii.id AS id', 'ii.invoice_id_fk AS invoice_id_fk', 'ii.line_index AS line_index'])
    .where('ii.type = :type AND ii.line_index IS NOT NULL', {
      type: ImportIssueType.PERIOD_COVERED,
    })
    .andWhere('i.deleted = false AND i.import_locked = false')
    .orderBy('ii.invoice_id_fk')
    .addOrderBy('ii.id')
    .getRawMany();
}

// Lettura dell'utenza a quella data.
export async function readingOn(
  m: EntityManager,
  utilityId: number,
  date: string,
): Promise<{
  id: number;
  invoice_id_fk: number | null;
  is_estimated: number;
  meter_constant: string | null;
} | null> {
  const row = await consumptions(m)
    .select([
      'c.id AS id',
      'c.invoice_id_fk AS invoice_id_fk',
      'c.is_estimated AS is_estimated',
      'c.meter_constant AS meter_constant',
    ])
    .where('c.utility_id_fk = :utilityId AND c.kind = :reading', {
      utilityId,
      reading: ConsumptionKind.READING,
    })
    .andWhere('c.deleted = false AND c.reading_date = :date', { date })
    .orderBy('c.id')
    .limit(1)
    .getRawOne();
  return row ?? null;
}

// Lettura precedente dell'utenza (per data): una lettura nuova non può essere più bassa.
// Solo letture reali (una stima più alta del dato vero non blocca) e non anteriori
// alla data dei dati completi (prima: altro contatore o dati parziali).
export async function previousReading(
  m: EntityManager,
  utilityId: number,
  date: string,
): Promise<{ reading_value: string; reading_date: unknown; meter_number: string | null } | null> {
  const row = await consumptions(m)
    .select([
      'c.reading_value AS reading_value',
      'c.reading_date AS reading_date',
      'c.meter_number AS meter_number',
    ])
    .where('c.utility_id_fk = :utilityId AND c.kind = :reading', {
      utilityId,
      reading: ConsumptionKind.READING,
    })
    .andWhere('c.deleted = false AND c.reading_value IS NOT NULL AND c.reading_date < :date', {
      date,
    })
    .andWhere('c.is_estimated = false')
    .andWhere(
      "c.reading_date >= COALESCE((SELECT s.data_complete_from FROM app_settings s WHERE s.id = 1), '1000-01-01')",
    )
    .orderBy('c.reading_date', 'DESC')
    .addOrderBy('c.id', 'DESC')
    .limit(1)
    .getRawOne();
  return row ?? null;
}

// Letture del contatore collegate alla fattura.
export function ownReadings(
  m: EntityManager,
  invoiceId: number,
): Promise<{ id: number; utility_id_fk: number }[]> {
  return consumptions(m)
    .select(['c.id AS id', 'c.utility_id_fk AS utility_id_fk'])
    .where('c.invoice_id_fk = :invoiceId AND c.kind = :reading AND c.deleted = false', {
      invoiceId,
      reading: ConsumptionKind.READING,
    })
    .getRawMany();
}

// Rilevazioni collegate alle righe della fattura.
export function linkedToLines(
  m: EntityManager,
  invoiceId: number,
): Promise<{ id: number; utility_id_fk: number }[]> {
  return consumptions(m)
    .select(['c.id AS id', 'c.utility_id_fk AS utility_id_fk'])
    .distinct(true)
    .innerJoin('invoice_lines', 'l', 'c.id = l.consumption_id_fk')
    .where('l.invoice_id_fk = :invoiceId', { invoiceId })
    .getRawMany();
}
