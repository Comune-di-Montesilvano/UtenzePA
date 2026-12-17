import { EntityManager } from 'typeorm';

// Utenze non cancellate degli ordini indicati, contate per tipo (una volta
// sola anche se in più ordini): tipo prevalente per il collegamento alla
// pagina Fabbisogno.
export function utilityTypeCounts(
  m: EntityManager,
  contractIds: number[],
): Promise<{ hard_type: string | null; n: number | string }[]> {
  return m
    .createQueryBuilder()
    .select('t.hard_type', 'hard_type')
    .addSelect('COUNT(DISTINCT u.id)', 'n')
    .from('contract_utilities', 'cu')
    .innerJoin('utilities', 'u', 'u.id = cu.utility_id AND u.deleted = false')
    .leftJoin('utility_types', 't', 't.id = u.utility_type_id_fk')
    .where('cu.contract_id IN (:...contractIds)', { contractIds })
    .groupBy('t.hard_type')
    .getRawMany();
}

// Utenze non cancellate dei contratti non cancellati di ogni convenzione,
// per tipo: tipo prevalente della convenzione quando non è indicato.
export function agreementTypeCounts(
  m: EntityManager,
  agreementIds: number[],
): Promise<{ agreement_id: number; hard_type: string | null; n: number | string }[]> {
  return m
    .createQueryBuilder()
    .select('c.consip_agreement_id', 'agreement_id')
    .addSelect('t.hard_type', 'hard_type')
    .addSelect('COUNT(DISTINCT u.id)', 'n')
    .from('contracts', 'c')
    .innerJoin('contract_utilities', 'cu', 'cu.contract_id = c.id')
    .innerJoin('utilities', 'u', 'u.id = cu.utility_id AND u.deleted = false')
    .leftJoin('utility_types', 't', 't.id = u.utility_type_id_fk')
    .where('c.deleted = false')
    .andWhere('c.consip_agreement_id IN (:...agreementIds)', { agreementIds })
    .groupBy('c.consip_agreement_id')
    .addGroupBy('t.hard_type')
    .getRawMany();
}

// Contratti in corso per convenzione (gemello di isContractInProgress):
// una convenzione scaduta con contratti in corso è «scaduta, in uso».
export function activeContractCounts(
  m: EntityManager,
  agreementIds: number[],
  today: string,
): Promise<{ agreement_id: number; n: number | string }[]> {
  return m
    .createQueryBuilder()
    .select('c.consip_agreement_id', 'agreement_id')
    .addSelect('COUNT(*)', 'n')
    .from('contracts', 'c')
    .where('c.deleted = false AND c.closed = false AND c.draft = false')
    .andWhere('(c.supply_expiry_date IS NULL OR c.supply_expiry_date >= :today)', { today })
    .andWhere('c.consip_agreement_id IN (:...agreementIds)', { agreementIds })
    .groupBy('c.consip_agreement_id')
    .getRawMany();
}
