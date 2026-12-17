import {toIsoDate} from '../../core/helpers/date.helper';
import type {MonthlyPoint} from '../utilities/consumptions/consumption.model';
import type {CostsHardType, CostsMonth} from './spending.model';

export interface CostsPeriod {
  from: string;
  to: string;
}

// Ultimi 12 mesi fino a oggi compreso (giorno locale).
export function last12Months(today: Date): CostsPeriod {
  const from = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate() + 1);
  return {from: toIsoDate(from), to: toIsoDate(today)};
}

export function yearPeriod(year: number): CostsPeriod {
  return {from: `${year}-01-01`, to: `${year}-12-31`};
}

// Serie in euro per il grafico dei consumi: la spesa del mese come «reale»,
// mese sempre pieno, niente fasce né stime (la spesa è solo fatturata).
export function spendPoints(monthly: CostsMonth[]): MonthlyPoint[] {
  return monthly.map(p => ({month: p.month, actual: p.spend, covered_days: p.days, days: p.days, estimated: 0}));
}

const TYPE_LABEL: Record<CostsHardType, string> = {
  LIGHT: 'Luce', GAS: 'Gas', WATER: 'Acqua', INTERNET: 'Connettività', OTHER: 'Altro',
};

export function typeLabel(t: CostsHardType): string {
  return TYPE_LABEL[t];
}

// Sotto il 60% dei giorni con dati il consumo è poco affidabile (soglia «dati
// insufficienti» del fabbisogno).
export function coverageWarning(coverage: number | null): boolean {
  return coverage !== null && coverage < 0.6;
}
