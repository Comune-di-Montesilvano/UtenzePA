import { EntityManager } from 'typeorm';
import { inChargeSql } from '@apis/utility/cost-status';
import { NOT_OFFSET_SQL } from '@apis/invoices/enum/payment-status.enum';
import { NOT_REJECTED_SQL } from '@apis/invoices/sdi-status';
import { COMMITMENT_SPENT, commitmentYears } from '@apis/spending/spending.queries';

// Letture del fabbisogno per tipo. Tutte le utenze non cancellate, qualunque
// contratto. Date come 'AAAA-MM-GG' (giorno, non istante), come le vuole il
// calcolo di spending/chapter-forecast.ts.

type Row = Record<string, unknown>;

const day = (col: string): string => `DATE_FORMAT(${col}, '%Y-%m-%d')`;

export function utilities(m: EntityManager): Promise<Row[]> {
  return m
    .createQueryBuilder()
    .select('u.id', 'id')
    .addSelect('u.utility_id', 'utility_code')
    .addSelect('t.hard_type', 'hard_type')
    .addSelect('u.budget_chapter_code_fk', 'chapter_id')
    .addSelect('u.estimated_annual_consumption', 'estimated_annual_consumption')
    .addSelect('u.arera_category', 'arera_category')
    .addSelect(inChargeSql('u'), 'in_charge')
    .from('utilities', 'u')
    .leftJoin('utility_types', 't', 't.id = u.utility_type_id_fk')
    .where('u.deleted = false')
    .getRawMany();
}

// Righe di fatture valide dell'utenza, dalla data in poi (fine periodo o data
// fattura) e fino al giorno del calcolo.
export function lines(
  m: EntityManager,
  ids: number[],
  since: string,
  cutoff: string,
): Promise<Row[]> {
  return m
    .createQueryBuilder()
    .select('il.utility_id_fk', 'utility_id')
    .addSelect('il.amount', 'amount')
    .addSelect(day('il.period_start'), 'period_start')
    .addSelect(day('il.period_end'), 'period_end')
    .addSelect(day('i.invoice_date'), 'invoice_date')
    .from('invoice_lines', 'il')
    .innerJoin(
      'invoices',
      'i',
      `i.id = il.invoice_id_fk AND i.deleted = false AND ${NOT_REJECTED_SQL('i')} AND ${NOT_OFFSET_SQL('i')}`,
    )
    .where('il.utility_id_fk IN (:...ids)', { ids })
    .andWhere('COALESCE(il.period_end, i.invoice_date) >= :since', { since })
    .andWhere('i.invoice_date <= :cutoff', { cutoff })
    .getRawMany();
}

export function consumptions(m: EntityManager, ids: number[], cutoff: string): Promise<Row[]> {
  return m
    .createQueryBuilder()
    .select('uc.id', 'id')
    .addSelect('uc.utility_id_fk', 'utility_id')
    .addSelect('uc.kind', 'kind')
    .addSelect(day('uc.reading_date'), 'reading_date')
    .addSelect('uc.reading_value', 'reading_value')
    .addSelect('uc.meter_number', 'meter_number')
    .addSelect('uc.meter_constant', 'meter_constant')
    .addSelect(day('uc.period_start'), 'period_start')
    .addSelect(day('uc.period_end'), 'period_end')
    .addSelect('uc.consumption', 'consumption')
    .addSelect('uc.is_estimated', 'is_estimated')
    .from('utility_consumptions', 'uc')
    .where('uc.utility_id_fk IN (:...ids) AND uc.deleted = false', { ids })
    .andWhere('COALESCE(uc.period_end, uc.reading_date) <= :cutoff', { cutoff })
    .getRawMany();
}

export function events(m: EntityManager, ids: number[]): Promise<Row[]> {
  return m
    .createQueryBuilder()
    .select('e.id', 'id')
    .addSelect('e.utility_id_fk', 'utility_id')
    .addSelect('e.type', 'type')
    .addSelect('e.third_party_id_fk', 'third_party_id_fk')
    .addSelect(day('e.requested_on'), 'requested_on')
    .addSelect(day('e.effective_on'), 'effective_on')
    .addSelect('e.date_unknown', 'date_unknown')
    .addSelect(day('e.cancelled_on'), 'cancelled_on')
    .addSelect('e.utilizer_grant_id_fk', 'utilizer_grant_id_fk')
    .addSelect('e.deleted', 'deleted')
    .addSelect('e.create_date', 'create_date')
    .from('utility_supply_events', 'e')
    .where('e.utility_id_fk IN (:...ids) AND e.deleted = false', { ids })
    .getRawMany();
}

// Capitoli non cancellati con natura e destinazione.
export function chapters(m: EntityManager): Promise<Row[]> {
  return m
    .createQueryBuilder()
    .select('b.id', 'id')
    .addSelect('b.chapter_code', 'chapter_code')
    .addSelect('b.article', 'article')
    .addSelect('b.description', 'description')
    .addSelect('b.hard_type', 'hard_type')
    .addSelect('d.name', 'destination')
    .from('budget_chapters', 'b')
    .leftJoin('spending_destinations', 'd', 'd.id = b.spending_destination_id')
    .where('b.deleted = false')
    .getRawMany();
}

// Annualità dell'esercizio degli impegni con importo, una riga per impegno:
// rimanenza = importo − quote spese; collegato a un contratto di fornitura che
// contiene un'utenza del capitolo dell'impegno.
export function commitments(m: EntityManager, year: number): Promise<Row[]> {
  const qb = commitmentYears(m);
  const linked = qb
    .subQuery()
    .select('1')
    .from('budget_commitment_contracts', 'bx')
    .innerJoin('contracts', 'cx', 'cx.id = bx.contract_id AND cx.deleted = false')
    .innerJoin('contract_utilities', 'cu', 'cu.contract_id = cx.id')
    .innerJoin(
      'utilities',
      'ux',
      'ux.id = cu.utility_id AND ux.deleted = false AND ux.budget_chapter_code_fk = bcm.budget_chapter_id_fk',
    )
    .where('bx.commitment_id = bcm.id')
    .getQuery();
  return qb
    .select('bcm.id', 'id')
    .addSelect('bcm.commitment_year', 'commitment_year')
    .addSelect('bcm.commitment_num', 'commitment_num')
    .addSelect('bcm.commitment_sub', 'commitment_sub')
    .addSelect('bcm.budget_chapter_id_fk', 'chapter_id')
    .addSelect(`bcy.amount - ${COMMITMENT_SPENT}`, 'remaining')
    .addSelect(`EXISTS ${linked}`, 'supply_linked')
    .where('bcm.deleted = false AND bcy.fiscal_year = :year AND bcy.amount IS NOT NULL', { year })
    .andWhere('bcm.budget_chapter_id_fk IS NOT NULL')
    .getRawMany();
}

// Quote dell'esercizio, per capitolo dell'impegno, di fatture senza righe per
// utenza (canoni): riducono la rimanenza ma i giorni restano previsti.
export function sharesWithoutLines(m: EntityManager, year: number): Promise<Row[]> {
  const qb = m.createQueryBuilder();
  const withLines = qb
    .subQuery()
    .select('1')
    .from('invoice_lines', 'il')
    .where('il.invoice_id_fk = i.id AND il.utility_id_fk IS NOT NULL')
    .getQuery();
  return qb
    .select('bcm.budget_chapter_id_fk', 'chapter_id')
    .addSelect('SUM(s.amount)', 'amount')
    .from('invoice_commitment_shares', 's')
    .innerJoin(
      'invoices',
      'i',
      `i.id = s.invoice_id_fk AND i.deleted = false AND ${NOT_REJECTED_SQL('i')}`,
    )
    .innerJoin('budget_commitments', 'bcm', 'bcm.id = s.commitment_id_fk AND bcm.deleted = false')
    .where('s.fiscal_year = :year', { year })
    .andWhere(`NOT EXISTS ${withLines}`)
    .groupBy('bcm.budget_chapter_id_fk')
    .getRawMany();
}

// Quote di canoni: fatture senza righe su utenze (non cancellate, non
// rifiutate, non compensate) sugli impegni del capitolo, fino al giorno del
// calcolo, dalla data `since` o degli esercizi `year - 1` e `year`.
export function feeShares(
  m: EntityManager,
  since: string,
  cutoff: string,
  year: number,
): Promise<Row[]> {
  const qb = m.createQueryBuilder();
  const withLines = qb
    .subQuery()
    .select('1')
    .from('invoice_lines', 'il')
    .where('il.invoice_id_fk = i.id AND il.utility_id_fk IS NOT NULL')
    .getQuery();
  return (
    qb
      .select('bcm.budget_chapter_id_fk', 'chapter_id')
      .addSelect('i.contratto_id_fk', 'contract_id')
      .addSelect('s.amount', 'amount')
      .addSelect('s.fiscal_year', 'fiscal_year')
      .addSelect(day('i.invoice_date'), 'invoice_date')
      .from('invoice_commitment_shares', 's')
      .innerJoin(
        'invoices',
        'i',
        `i.id = s.invoice_id_fk AND i.deleted = false AND ${NOT_REJECTED_SQL('i')} AND ${NOT_OFFSET_SQL('i')}`,
      )
      .innerJoin(
        'budget_commitments',
        'bcm',
        'bcm.id = s.commitment_id_fk AND bcm.deleted = false AND bcm.budget_chapter_id_fk IS NOT NULL',
      )
      .where(`NOT EXISTS ${withLines}`)
      // Solo fatture di un contratto di fornitura (con utenze): lavori e servizi
      // una tantum senza contratto di fornitura non sono un canone.
      .andWhere(
        'EXISTS (SELECT 1 FROM contract_utilities cu WHERE cu.contract_id = i.contratto_id_fk)',
      )
      .andWhere('i.invoice_date <= :cutoff', { cutoff })
      .andWhere('(i.invoice_date >= :since OR s.fiscal_year >= :prev)', { since, prev: year - 1 })
      .getRawMany()
  );
}

// Tipi delle utenze dei contratti collegati agli impegni di ogni capitolo:
// tab dei capitoli pagati a canone senza natura e senza utenze proprie.
export function chapterContractTypes(m: EntityManager): Promise<Row[]> {
  return m
    .createQueryBuilder()
    .select('bcm.budget_chapter_id_fk', 'chapter_id')
    .distinct(true)
    .addSelect('t.hard_type', 'hard_type')
    .from('budget_commitments', 'bcm')
    .innerJoin('budget_commitment_contracts', 'bx', 'bx.commitment_id = bcm.id')
    .innerJoin('contracts', 'cx', 'cx.id = bx.contract_id AND cx.deleted = false')
    .innerJoin('contract_utilities', 'cu', 'cu.contract_id = cx.id')
    .innerJoin('utilities', 'ux', 'ux.id = cu.utility_id AND ux.deleted = false')
    .innerJoin('utility_types', 't', 't.id = ux.utility_type_id_fk')
    .where(
      'bcm.deleted = false AND bcm.budget_chapter_id_fk IS NOT NULL AND t.hard_type IS NOT NULL',
    )
    .getRawMany();
}

// Contratti aperti delle utenze, con la convenzione: parametri dell'anno dopo
// e canoni per contratto.
export function utilityContracts(m: EntityManager): Promise<Row[]> {
  return m
    .createQueryBuilder()
    .select('cu.utility_id', 'utility_id')
    .addSelect('c.id', 'contract_id')
    .addSelect('c.consip_agreement_id', 'agreement_id')
    .addSelect(day('c.supply_start_date'), 'supply_start_date')
    .from('contract_utilities', 'cu')
    .innerJoin(
      'contracts',
      'c',
      'c.id = cu.contract_id AND c.deleted = false AND c.closed = false AND c.draft = false',
    )
    .getRawMany();
}

// Contratti di fornitura aperti con il tipo delle loro utenze (pannello
// Parametri): una riga per contratto e tipo. Anche utenze cancellate, come per
// i canoni: un contratto del canone resta nei Parametri.
export function contractsOfTypes(m: EntityManager): Promise<Row[]> {
  return m
    .createQueryBuilder()
    .select('c.id', 'id')
    .distinct(true)
    .addSelect('t.hard_type', 'hard_type')
    .addSelect('c.consip_agreement_id', 'agreement_id')
    .addSelect('c.cig_contract', 'cig')
    .addSelect('c.consip_order', 'consip_order')
    .addSelect(
      "COALESCE(tp.company_name, TRIM(CONCAT(COALESCE(tp.last_name, ''), ' ', COALESCE(tp.first_name, ''))))",
      'supplier',
    )
    .addSelect('ca.name', 'agreement')
    .from('contracts', 'c')
    .innerJoin('contract_utilities', 'cu', 'cu.contract_id = c.id')
    .innerJoin('utilities', 'u', 'u.id = cu.utility_id')
    .innerJoin('utility_types', 't', 't.id = u.utility_type_id_fk AND t.hard_type IS NOT NULL')
    .leftJoin('third_parties', 'tp', 'tp.id = c.supplier_id_fk')
    .leftJoin('consip_agreement', 'ca', 'ca.id = c.consip_agreement_id AND ca.deleted = false')
    .where('c.deleted = false AND c.closed = false AND c.draft = false')
    .getRawMany();
}

// Contratto / convenzione esistente e non cancellato.
export async function contractExists(m: EntityManager, id: number): Promise<boolean> {
  const row = await m
    .createQueryBuilder()
    .select('c.id', 'id')
    .from('contracts', 'c')
    .where('c.id = :id AND c.deleted = false', { id })
    .getRawOne();
  return !!row;
}

export async function agreementExists(m: EntityManager, id: number): Promise<boolean> {
  const row = await m
    .createQueryBuilder()
    .select('a.id', 'id')
    .from('consip_agreement', 'a')
    .where('a.id = :id AND a.deleted = false', { id })
    .getRawOne();
  return !!row;
}
