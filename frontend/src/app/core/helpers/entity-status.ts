import {ContractKind} from '../../pages/contracts/contract-kind';
import {AssetStatus} from '../../pages/assets/enum/asset-status.enum';
import {
  INSPECTION_LABEL,
  InspectionStatus,
  PLANT_STATUS_LABEL,
  PlantStatus,
  POSITION_LABEL,
  PositionQuality,
} from '../../pages/plants/plant.model';
import {ContractDirection, ContractStatus, DIRECTION_LABEL, DisplayStatus, STATUS_LABEL} from '../../pages/utilizer-grant/real-estate-contract.model';
import {todayIso, toIsoDate} from './date.helper';
import {ExpireState} from '../../pages/utilities/enum/expire-state.enum';
import {formatEuro} from './number-format';

// Badge di stato di schede ed elenchi: tono semantico + testo. Funzioni pure,
// unica fonte dei colori degli stati in tutta l'app (header, tabelle
// collegamenti, anteprime, colonne degli elenchi): mai toni decisi altrove.
export type Tone = 'ok' | 'warn' | 'danger' | 'off' | 'info';

export interface StatusInfo {
  tone: Tone;
  label: string;
  icon?: string;
  tooltip?: string;
}

// Fattura con totale documento negativo.
export const CREDIT_NOTE_BADGE: StatusInfo = {
  tone: 'info', label: 'Nota di credito', icon: 'undo', tooltip: 'Totale documento negativo',
};

// Dato importato dalla contabilità (source = ACCOUNTING).
export const ACCOUNTING_BADGE: StatusInfo = {
  tone: 'info', label: 'Da contabilità', icon: 'account_balance',
  tooltip: "Arriva dall'import della contabilità: con l'import acceso si modifica in ragioneria",
};

export function isCreditNote(total: number | string | null | undefined): boolean {
  return total !== null && total !== undefined && `${total}` !== '' && Number(total) < 0;
}

const isoOf = (v: Date | string): string => (typeof v === 'string' ? v.slice(0, 10) : toIsoDate(v));

export function assetStatus(status: string | null | undefined): StatusInfo {
  switch (status) {
    case AssetStatus.ATTIVO: return {tone: 'ok', label: 'Attivo', icon: 'check_circle'};
    case AssetStatus.DA_VERIFICARE: return {tone: 'warn', label: 'Da verificare', icon: 'help'};
    case AssetStatus.DISMESSO: return {tone: 'off', label: 'Dismesso', icon: 'block'};
    default: return {tone: 'off', label: 'Stato non indicato', icon: 'help_outline'};
  }
}

// Immobile senza tipologia o funzione (stesso criterio dell'anomalia in dashboard).
export function unclassifiedStatus(natureId: number | null | undefined, functionId: number | null | undefined): StatusInfo | null {
  if (natureId != null && functionId != null) return null;
  return {
    tone: 'warn',
    label: 'Da classificare',
    icon: 'help_outline',
    tooltip: 'Mancano tipologia o funzione: sparisce dopo averle salvate',
  };
}

// Utenza volturata a un terzo (decisione utente 2026-10-19): né attiva né
// cessata per il Comune, stato fisico non noto. Gemelli di isTransferred /
// isInCharge del backend (cost-status.ts): intestatario di oggi dallo storico.
export interface UtilitySupplyLike {
  supply_active?: boolean | null;
  transferred_to_third_party_id?: number | null;
  // Richiesta in sospeso (attivazione o cessazione senza data effettiva).
  supply_pending?: {type: string} | null;
}

export function isTransferredUtility(u: UtilitySupplyLike | null | undefined): boolean {
  return u?.transferred_to_third_party_id !== null && u?.transferred_to_third_party_id !== undefined;
}

// In carico al Comune: attiva e intestata al Comune.
export function isInChargeUtility(u: UtilitySupplyLike | null | undefined): boolean {
  return u?.supply_active === true && !isTransferredUtility(u);
}

export const TRANSFERRED_UTILITY_STATUS: StatusInfo = {
  tone: 'info', label: 'Volturata', icon: 'swap_horiz',
  tooltip: 'Intestata a un terzo: né attiva né cessata per il Comune',
};

// Stato dall'utenza (volturata prima di tutto) o dal solo dato di fornitura.
export function utilityStatus(u: UtilitySupplyLike | boolean | null | undefined): StatusInfo {
  if (u !== null && typeof u === 'object' && isTransferredUtility(u)) return TRANSFERRED_UTILITY_STATUS;
  const active = u !== null && typeof u === 'object' ? u.supply_active : u;
  if (active === true) return {tone: 'ok', label: 'Attiva', icon: 'power'};
  // Mai attivata, attivazione richiesta: non è cessata.
  if (active === false && typeof u === 'object' && u?.supply_pending?.type === 'ACTIVATION') {
    return {tone: 'warn', label: 'In attivazione', icon: 'pending'};
  }
  // Rosso: fornitura chiusa, si deve notare in mezzo alle attive.
  if (active === false) return {tone: 'danger', label: 'Cessata', icon: 'power_off'};
  return {tone: 'warn', label: 'Fornitura non indicata', icon: 'help_outline'};
}

export const METER_REMOVED_STATUS: StatusInfo = {tone: 'off', label: 'Contatore rimosso', icon: 'remove_circle_outline'};

export function utilityFlags(meterRemoved: boolean | null | undefined, withoutPosition: boolean): StatusInfo[] {
  const flags: StatusInfo[] = [];
  if (meterRemoved) flags.push(METER_REMOVED_STATUS);
  if (withoutPosition) flags.push({tone: 'warn', label: 'Senza posizione', icon: 'location_off'});
  return flags;
}

// Disalimentabilità dell'utenza: null = non nota (nessun badge).
export function disconnectableStatus(value: boolean | null | undefined): StatusInfo | null {
  if (value === true) return {tone: 'ok', label: 'Sì', tooltip: 'Si può disalimentare'};
  if (value === false) return {tone: 'warn', label: 'No', icon: 'power', tooltip: 'Non disalimentabile'};
  return null;
}

// Scadenza dell'affidamento dell'utenza (expiryStatus calcolato dal backend).
const EXPIRE_LABEL: Record<ExpireState, string> = {
  [ExpireState.ACTIVE]: 'Attiva',
  [ExpireState.EXPIRING30]: 'In scadenza (30gg)',
  [ExpireState.EXPIRING60]: 'In scadenza (60gg)',
  [ExpireState.EXPIRING90]: 'In scadenza (90gg)',
  [ExpireState.EXPIRING120]: 'In scadenza (120gg)',
  [ExpireState.EXPIRED]: 'Scaduta',
};

export function expiryStatus(state: ExpireState | null | undefined): StatusInfo | null {
  if (!state) return null;
  const tone: Tone = state === ExpireState.ACTIVE ? 'ok' : state === ExpireState.EXPIRED ? 'danger' : 'warn';
  return {tone, label: EXPIRE_LABEL[state] ?? state};
}

// Capitolo con impegnato/fatturato oltre lo stanziamento assestato.
export const OVER_BUDGET_STATUS: StatusInfo = {tone: 'danger', label: "Oltre l'assestato", icon: 'trending_up'};

// Elemento eliminato (soft delete) negli elenchi.
// Utente di sistema: Disattivo = non può entrare.
export function userStatus(status: string | null | undefined): StatusInfo {
  return status === 'Disattivo'
    ? {tone: 'danger', label: 'Disattivo', icon: 'block'}
    : {tone: 'ok', label: 'Attivo', icon: 'check_circle'};
}

export function deletedStatus(label = 'Eliminato'): StatusInfo {
  return {tone: 'off', label, icon: 'delete'};
}

// "Manutenzione a carico di" (stato calcolato dal backend, maintenance-status.ts).
export function maintenanceStatus(info: {status: string} | null | undefined): StatusInfo {
  switch (info?.status) {
    case 'SUPPLIER': return {tone: 'info', label: 'Fornitore', icon: 'local_shipping'};
    case 'COUNTERPARTY': return {tone: 'info', label: 'Controparte', icon: 'handshake'};
    default: return {tone: 'ok', label: 'Comune', icon: 'account_balance'};
  }
}

// "A carico di" (stato calcolato dal backend, cost-status.ts).
export function costStatus(info: {status: string} | null | undefined): StatusInfo {
  switch (info?.status) {
    case 'TO_TRANSFER': return {tone: 'warn', label: 'Da volturare', icon: 'pending_actions'};
    case 'TRANSFERRED': return {tone: 'info', label: 'Volturata', icon: 'swap_horiz'};
    case 'TO_RECOVER': return {tone: 'danger', label: 'Da reintestare', icon: 'assignment_return'};
    case 'TO_DECIDE': return {tone: 'warn', label: 'Da decidere', icon: 'help'};
    default: return {tone: 'ok', label: 'Comune', icon: 'account_balance'};
  }
}

export function plantStatus(status: PlantStatus | null | undefined): StatusInfo {
  switch (status) {
    case 'ACTIVE': return {tone: 'ok', label: PLANT_STATUS_LABEL.ACTIVE, icon: 'check_circle'};
    case 'TO_VERIFY': return {tone: 'warn', label: PLANT_STATUS_LABEL.TO_VERIFY, icon: 'help'};
    case 'DECOMMISSIONED': return {tone: 'off', label: PLANT_STATUS_LABEL.DECOMMISSIONED, icon: 'block'};
    default: return {tone: 'off', label: 'Stato non indicato', icon: 'help_outline'};
  }
}

export function positionStatusInfo(q: PositionQuality): StatusInfo {
  switch (q) {
    case 'PRECISE': return {tone: 'ok', label: POSITION_LABEL.PRECISE, icon: 'my_location'};
    case 'FROM_ASSET': return {tone: 'ok', label: POSITION_LABEL.FROM_ASSET, icon: 'apartment'};
    case 'ESTIMATED': return {tone: 'warn', label: POSITION_LABEL.ESTIMATED, icon: 'location_searching'};
    default: return {tone: 'danger', label: POSITION_LABEL.MISSING, icon: 'location_off'};
  }
}

export function inspectionStatusInfo(s: InspectionStatus | null | undefined): StatusInfo | null {
  switch (s) {
    case 'OVERDUE': return {tone: 'danger', label: INSPECTION_LABEL.OVERDUE, icon: 'event_busy'};
    case 'DUE_SOON': return {tone: 'warn', label: INSPECTION_LABEL.DUE_SOON, icon: 'event'};
    case 'OK': return {tone: 'ok', label: INSPECTION_LABEL.OK, icon: 'event_available'};
    default: return null;
  }
}

// Stesso criterio di Contract.isCurrent: chiuso = mai corrente; senza
// scadenza = in corso; scadenza uguale a oggi = ancora in corso.
export function supplyContractStatus(
  c: {closed?: boolean | null; draft?: boolean | null; supply_start_date?: Date | string | null; supply_expiry_date?: Date | string | null},
  today = todayIso(),
): StatusInfo {
  // Ordine non ancora emesso: non è un contratto valido, mai «in corso».
  if (c.draft) {
    return {tone: 'info', label: 'Bozza', icon: 'edit_note', tooltip: 'Ordine non ancora emesso: non copre le utenze e non riceve fatture'};
  }
  if (c.closed) return {tone: 'off', label: 'Chiuso', icon: 'lock'};
  if (c.supply_expiry_date && isoOf(c.supply_expiry_date) < today) {
    return {tone: 'danger', label: 'Scaduto', icon: 'event_busy'};
  }
  // Decorrenza futura: come la barra di validità, non ancora il contratto corrente.
  if (c.supply_start_date && isoOf(c.supply_start_date) > today) {
    return {tone: 'info', label: 'Non ancora iniziato', icon: 'schedule'};
  }
  return {tone: 'ok', label: 'In corso', icon: 'check_circle'};
}

// Contratti di fornitura nella scheda utenza: prima quelli in corso, poi per
// decorrenza decrescente; senza decorrenza in fondo; a parità id decrescente.
export function sortSupplyContracts<T extends {id: number; closed?: boolean | null; draft?: boolean | null;
  supply_start_date?: Date | string | null; supply_expiry_date?: Date | string | null}>(
  contracts: T[], today = todayIso(),
): T[] {
  const current = (c: T) => (supplyContractStatus(c, today).tone === 'ok' ? 0 : 1);
  const start = (c: T) => (c.supply_start_date ? isoOf(c.supply_start_date) : '');
  return [...contracts].sort((a, b) =>
    current(a) - current(b) || start(b).localeCompare(start(a)) || b.id - a.id);
}

const euro = (v: number | null | undefined): string =>
  formatEuro(Number(v ?? 0));

// Esercizio in corso del capitolo di spesa (badge della scheda). Con impegni
// senza importo l'impegnato è parziale: il disponibile è solo un massimo.
export function chapterBudgetStatus(
  y: {adjusted_budget: number | null; available: number | null; over_budget: boolean; commitments_without_amount?: number}
    | null | undefined,
): StatusInfo {
  if (!y || y.adjusted_budget === null) return {tone: 'off', label: 'Assestato non indicato', icon: 'help_outline'};
  if (y.over_budget) return {tone: 'danger', label: "Oltre l'assestato", icon: 'report'};
  if (y.commitments_without_amount) {
    return {
      tone: 'warn',
      label: `Da impegnare al massimo ${euro(y.available)}`,
      icon: 'warning',
      tooltip: `${y.commitments_without_amount} impegni senza importo: l'impegnato è parziale`,
    };
  }
  if (!y.available) return {tone: 'info', label: 'Assestato tutto impegnato', icon: 'check_circle'};
  return {tone: 'ok', label: `Da impegnare ${euro(y.available)}`, icon: 'check_circle',
    tooltip: 'Assestato meno impegnato'};
}

// Stessa regola del validatore cigRequiredUnlessExempt del dialog.
export function supplyContractFlags(c: {cig_contract?: string | null; contract_kind?: ContractKind | null; closed?: boolean | null; draft?: boolean | null}): StatusInfo[] {
  if (c.contract_kind === ContractKind.FREE) return [{tone: 'info', label: 'A titolo gratuito', icon: 'volunteer_activism'}];
  if (c.contract_kind === ContractKind.CIG_EXEMPT) return [{tone: 'info', label: 'Escluso da CIG', icon: 'info'}];
  if (!(c.cig_contract ?? '').trim() && !c.closed && !c.draft) {
    return [{tone: 'danger', label: 'Senza CIG', icon: 'report', tooltip: 'Senza CIG il contratto è considerato inesistente'}];
  }
  return [];
}

export function grantDirectionStatus(d: ContractDirection | null | undefined): StatusInfo | null {
  if (d === 'ACTIVE') return {tone: 'ok', label: DIRECTION_LABEL.ACTIVE, icon: 'south_west'};
  if (d === 'PASSIVE') return {tone: 'warn', label: DIRECTION_LABEL.PASSIVE, icon: 'north_east'};
  return null;
}

export function grantStatus(s: DisplayStatus | null | undefined): StatusInfo {
  switch (s) {
    case 'ACTIVE': return {tone: 'ok', label: STATUS_LABEL.ACTIVE, icon: 'check_circle'};
    case 'EXPIRING': return {tone: 'warn', label: STATUS_LABEL.EXPIRING, icon: 'schedule'};
    case 'EXPIRED': return {tone: 'danger', label: STATUS_LABEL.EXPIRED, icon: 'event_busy'};
    case 'DISPUTED': return {tone: 'danger', label: STATUS_LABEL.DISPUTED, icon: 'gavel'};
    case 'RETURNED': return {tone: 'off', label: STATUS_LABEL.RETURNED, icon: 'undo'};
    case 'TERMINATED': return {tone: 'off', label: STATUS_LABEL.TERMINATED, icon: 'block'};
    default: return {tone: 'off', label: 'Stato non calcolato', icon: 'help_outline'};
  }
}

// Avviso quando lo stato calcolato dalle date diverge da quello dichiarato
// (dichiarato Attivo e calcolato In scadenza è normale, non si segnala).
export function grantFlags(declared: ContractStatus | null | undefined, computed: DisplayStatus | null | undefined): StatusInfo[] {
  if (!declared || !computed || declared === computed) return [];
  if (declared === 'ACTIVE' && computed === 'EXPIRING') return [];
  return [{
    tone: 'warn',
    label: `Stato dichiarato: ${STATUS_LABEL[declared]}`,
    icon: 'sync_problem',
    tooltip: 'Lo stato calcolato dalle date è diverso da quello dichiarato',
  }];
}

// Ruoli dei soggetti terzi (calcolati dal backend dai collegamenti).
const PARTY_ROLE_BADGE: Record<string, StatusInfo> = {
  supplier: {tone: 'info', label: 'Fornitore', icon: 'local_shipping'},
  lessor: {tone: 'info', label: 'Locatore', icon: 'key'},
  tenant: {tone: 'info', label: 'Conduttore', icon: 'home'},
};

export function partyRoleBadges(roles: string[] | null | undefined): StatusInfo[] {
  return (roles ?? []).map(r => PARTY_ROLE_BADGE[r]).filter((b): b is StatusInfo => !!b);
}
