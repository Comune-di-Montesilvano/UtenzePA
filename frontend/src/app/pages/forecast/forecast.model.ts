// Gemelli delle risposte di apis/forecast (fabbisogno per tipo di utenza).

export type ForecastHardType = 'LIGHT' | 'GAS' | 'WATER' | 'INTERNET';
export type ForecastTab = ForecastHardType | 'MIXED';
export type ForecastSource = 'history' | 'annual' | 'spend' | 'bills' | 'none';
export type PlanStatus = 'ok' | 'short';

export interface CurrentPlanTotals {
  commit: number;
  move: number;
  move_from_commitments: number;
  variation: number;
}

export interface MoveIn {
  from: number;
  amount: number;
  reduce: {commitment_id: number; amount: number}[];
}

export interface CurrentAction {
  chapter_id: number;
  commit: number;
  moves_in: MoveIn[];
  variation: number;
}

export interface CurrentPlan {
  balance: number;
  status: PlanStatus;
  actions: CurrentAction[];
  totals: CurrentPlanTotals;
}

export interface NextPlan {
  balance: number;
  status: PlanStatus;
  moves: {from: number; to: number; amount: number}[];
  extra: number;
  free: number;
}

export interface ForecastSummary {
  computed_at: string;
  year: number;
  types: {
    hard_type: ForecastTab;
    current: {balance: number; status: PlanStatus; totals: CurrentPlanTotals};
    next: {balance: number; status: PlanStatus; extra: number; free: number};
  }[];
}

export interface CurrentRow {
  chapter_id: number;
  label: string;
  destination: string | null;
  utilities: number;
  billed: number;
  expected: number;
  committed: number;
  remaining: number;
  to_commit: number | null;
  non_supply_remaining: number;
  paid_elsewhere: number;
  shares_without_lines: number;
  coverage: number;
  balance: number;
  alert: 'short' | 'insufficient_data' | null;
}

export interface NextRow {
  chapter_id: number;
  label: string;
  destination: string | null;
  prev_year_spend: number;
  expected: number;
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
    rows: CurrentRow[];
    plan: CurrentPlan;
    commitments: {id: number; label: string; chapter_id: number}[];
  };
  next: {rows: NextRow[]; plan: NextPlan};
  without_chapter: {utilities: number; billed: number; expected: number; next_expected: number};
}

export interface UtilityYear {
  year: number;
  billed: number;
  expected: number;
  days: number;
  good_days: number;
  source: ForecastSource;
  unit_price: number | null;
}

export interface UtilityForecast {
  id: number;
  utility_code: string | null;
  hard_type: ForecastHardType | null;
  chapter_id: number | null;
  tab: ForecastTab | null;
  source: ForecastSource;
  unit_price: number | null;
  years: UtilityYear[];
}
