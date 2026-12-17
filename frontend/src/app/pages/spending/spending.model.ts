import type {MonthlyPoint} from '../utilities/consumptions/consumption.model';

export interface YearSpending {
  year: number;
  total: number;
  invoices: number;
}

export interface AssetSpending {
  years: YearSpending[];
  shared_utilities: number;
}

export interface ChapterSummary {
  budget_chapter_id: number | null;
  chapter_code: string | null;
  article: number | null;
  description: string | null;
  utilities: number;
  committed: {year: number; amount: number | null; commitment_id: number}[];
  spent: {year: number; total: number}[];
}

// Costi e consumi di un immobile o impianto (gemello di apis/spending/perimeter-costs.ts).
export type CostsHardType = 'LIGHT' | 'GAS' | 'WATER' | 'INTERNET' | 'OTHER';

export type CostsMonth = MonthlyPoint & {spend: number; meters_total?: number; meters_covered?: number};

export interface PerimeterUtilityCosts {
  id: number;
  utility_code: string | null;
  type_name: string | null;
  cost_status: string | null;
  direct: boolean;
  plants: string[];
  shared: boolean;
  spend: number;
  consumption: number | null;
  unit_cost: number | null;
  coverage: number | null;
  monthly: CostsMonth[];
}

export interface PerimeterTypeCosts {
  hard_type: CostsHardType;
  unit: string | null;
  spend: number;
  consumption: number | null;
  unit_cost: number | null;
  coverage: number | null;
  meters: number;
  monthly: CostsMonth[];
  utilities: PerimeterUtilityCosts[];
}

export interface PerimeterCosts {
  from: string;
  to: string;
  total: {spend: number; utilities: number};
  monthly_spend: {month: string; by_type: Partial<Record<CostsHardType, number>>}[];
  types: PerimeterTypeCosts[];
  years: number[];
}
