// Gemelli delle risposte di apis/forecast (fabbisogno per tipo di utenza).

export type ForecastHardType = 'LIGHT' | 'GAS' | 'WATER' | 'INTERNET';
export type ForecastTab = ForecastHardType | 'MIXED';
export type ForecastSource = 'history' | 'annual' | 'spend' | 'bills' | 'fee' | 'similar' | 'none';
export type PlanStatus = 'ok' | 'short';
export type CurrentOutcome = 'ok' | 'commit' | 'receive' | 'variation';

export type CurrentStep =
  | {kind: 'commit'; chapter_id: number; amount: number}
  | {kind: 'move'; chapter_id: number; from_chapter_id: number; amount: number;
    reduce: {commitment_id: number; amount: number}[]}
  | {kind: 'variation'; chapter_id: number; amount: number}
  | {kind: 'assign_chapter'; chapter_id: null; amount: number; utilities: number};

export type NextStep =
  | {kind: 'move'; chapter_id: number; from_chapter_id: number; amount: number}
  | {kind: 'extra'; chapter_id: number; amount: number}
  | {kind: 'extra'; chapter_id: null; amount: number; utilities: number};

export interface CurrentHeadline {
  status: PlanStatus;
  // Ancora da fatturare fino al 31/12, utenze senza capitolo comprese.
  to_bill: number;
  // Impegni rimasti + da impegnare.
  available: number;
  balance: number;
}

export interface NextHeadline {
  status: PlanStatus;
  need: number;
  budget: number;
  short: number;
  surplus: number;
  moves: number;
  extra: number;
}

export interface ForecastSummary {
  computed_at: string;
  year: number;
  types: {hard_type: ForecastTab; current: CurrentHeadline; next: NextHeadline}[];
}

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
  to_bill: number;
  total: number;
  committed: number;
  remaining: number;
  to_commit: number | null;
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
  current_total: number;
  // Serve rispetto alla spesa di quest'anno, in %.
  change_pct: number | null;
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
    commitments: {id: number; label: string; chapter_id: number}[];
    without_chapter: {utilities: number; billed: number; to_bill: number};
  };
  next: {
    headline: NextHeadline;
    steps: NextStep[];
    rows: NextRow[];
    without_chapter: {utilities: number; need: number};
  };
  // Parametri dell'anno prossimo: contratti e convenzioni del tipo.
  contracts: ContractParams[];
  agreements: AgreementParams[];
}

export interface ContractParams {
  id: number;
  label: string;
  agreement_id: number | null;
  usage_increase_pct: number | null;
  fee: {annual: number; manual: boolean; ended: boolean; chapter_ids: number[]} | null;
  fee_annual: number | null;
  fee_increase_pct: number | null;
  excluded: boolean;
}

export interface AgreementParams {
  id: number;
  name: string;
  price_current: number | null;
  price_next: number | null;
  usage_increase_pct: number | null;
}

export interface ContractSettingValue {
  usage_increase_pct: number | null;
  fee_annual: number | null;
  fee_increase_pct: number | null;
  excluded: boolean;
}

export interface AgreementSettingValue {
  price_current: number | null;
  price_next: number | null;
  usage_increase_pct: number | null;
}

export interface UtilityYear {
  year: number;
  billed: number;
  expected: number;
  days: number;
  reliable: number;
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
