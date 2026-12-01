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
    .innerJoin('utilities', 'u', 'u.id = cu.utility_id AND u.deleted = 0')
    .leftJoin('utility_types', 't', 't.id = u.utility_type_id_fk')
    .where('cu.contract_id IN (:...contractIds)', { contractIds })
    .groupBy('t.hard_type')
    .getRawMany();
}
