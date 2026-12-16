import {inject, Injectable} from '@angular/core';
import {HttpClient, HttpHeaders} from '@angular/common/http';
import {Observable} from 'rxjs';
import {environment} from '../../../environments/environment';
import {AuthService} from '../../services/auth.service';

// Anomalie dei dati (GET /anomalies): dashboard e segnalazioni degli elenchi.
// Perché il capitolo dell'utenza non si ricava dalla destinazione di spesa.
export type DerivationReason = 'no_destination' | 'ambiguous' | 'no_chapter';

export const DERIVATION_REASON_LABEL: Record<DerivationReason, string> = {
  no_destination: 'nessun immobile o impianto con destinazione',
  ambiguous: 'immobili o impianti con destinazioni diverse',
  no_chapter: 'nessun capitolo per destinazione e natura',
};

export interface CommitmentAnomaly {
  id: number;
  label: string;
  chapter: string;
  fiscal_year: number;
  amount: number | null;
  remaining: number | null;
}

export interface AnomalyList<T> {
  count: number;
  items: T[];
}

export interface ContractAnomaly {
  id: number;
  supplier: string | null;
  agreement: string | null;
  supply_expiry_date: string | null;
  utilities: number;
}

export interface UtilityAnomaly {
  id: number;
  utility_id: string;
  type: string | null;
  contracts?: string | null;
}

// Pratica in sospeso: giorni dalla data dell'evento.
export type PendingUtilityAnomaly = UtilityAnomaly & {pending_days: number};

export interface ChapterAnomaly {
  id: number;
  chapter: string;
  description: string | null;
}

export interface Anomalies {
  contracts_without_cig: AnomalyList<ContractAnomaly>;
  active_utilities_without_contract: AnomalyList<UtilityAnomaly>;
  active_utilities_without_cig_contract: AnomalyList<UtilityAnomaly>;
  utilities_with_overlapping_contracts: AnomalyList<UtilityAnomaly>;
  duplicate_cigs: AnomalyList<{cig: string; contracts: number[]}>;
  // Ordini in bozza con inizio previsto già passato.
  contracts_draft_overdue: AnomalyList<{id: number; cig_contract: string | null; supply_start_date: string}>;
  real_estate_contracts_without_assets: AnomalyList<{id: number; counterparty: string | null; subject: string | null}>;
  plants_without_position: AnomalyList<{id: number; code: string; name: string; type: string}>;
  active_utilities_without_position: AnomalyList<UtilityAnomaly>;
  plants_without_asset: AnomalyList<{id: number; code: string; name: string; type: string}>;
  plants_fire_equipment_overdue: AnomalyList<{id: number; code: string; name: string; type: string}>;
  plants_missing_inspections: AnomalyList<{id: number; code: string; name: string; type: string; missing: string}>;
  utilities_with_reactive_penalty: AnomalyList<UtilityAnomaly>;
  utilities_remote_meter_stale: AnomalyList<UtilityAnomaly & {last_reading: string | null}>;
  utilities_duplicate_meter: AnomalyList<UtilityAnomaly & {meter: string; others: string}>;
  real_estate_contracts_without_parties: AnomalyList<{id: number; subject: string | null}>;
  third_parties_without_identifier: AnomalyList<{id: number; name: string; type: string}>;
  active_utilities_without_arera_category: AnomalyList<UtilityAnomaly>;
  active_gas_utilities_without_use_category: AnomalyList<UtilityAnomaly>;
  utilities_to_transfer: AnomalyList<PendingUtilityAnomaly>;
  utilities_to_recover: AnomalyList<PendingUtilityAnomaly>;
  utilities_to_decide: AnomalyList<PendingUtilityAnomaly>;
  pending_activations: AnomalyList<PendingUtilityAnomaly>;
  pending_cessations: AnomalyList<PendingUtilityAnomaly>;
  assets_without_classification: AnomalyList<{id: number; asset_name: string; missing: string}>;
  rented_assets_without_passive_contract: AnomalyList<{id: number; asset_name: string}>;
  // period 'gg/mm/aaaa-gg/mm/aaaa'; null = riga senza periodo (conta la data fattura).
  invoices_outside_supply_periods: AnomalyList<{invoice_id: number; number: string; invoice_date: string; utility_id: number; utility_code: string; period: string | null}>;
  utilities_with_uncommitted_chapter: AnomalyList<UtilityAnomaly & {chapter: string}>;
  active_utilities_without_chapter: AnomalyList<UtilityAnomaly>;
  chapters_over_budget: AnomalyList<ChapterAnomaly & {adjusted_budget: number; committed: number; invoiced: number}>;
  chapters_without_budget: AnomalyList<ChapterAnomaly>;
  invoice_lines_without_utility: AnomalyList<{invoice_id: number; number: string; supply_code: string | null; amount: number}>;
  assets_without_cadastre: AnomalyList<{id: number; asset_name: string}>;
  assets_without_mef_id: AnomalyList<{id: number; asset_name: string}>;
  units_without_subordinate: AnomalyList<{id: number; asset_name: string}>;
  functions_without_mef_type: AnomalyList<{id: number; name: string}>;
  invoice_import_stalled: AnomalyList<{last_success_at: string | null; last_error: string | null}>;
  invoice_import_pending: AnomalyList<{id: number; supplier: string | null; number: string | null; date: string | null}>;
  invoice_sdi_outcome_discarded: AnomalyList<{invoice_id: number; number: string}>;
  invoice_patterns_unknown: AnomalyList<{supplier_id: number; supplier: string; structure_key: string; count: number; structures: number; message_id: number}>;
  invoice_import_issues: AnomalyList<{id: number; message_id: number; invoice_id: number | null; number: string | null; type: string; detail: string; utility_id: number | null; pattern: string | null}>;
  commitments_overspent: AnomalyList<CommitmentAnomaly>;
  commitments_without_contract: AnomalyList<CommitmentAnomaly>;
  commitments_without_amount: AnomalyList<CommitmentAnomaly>;
  // Fatture divise a mano con quote che non sommano al totale.
  invoices_shares_mismatch: AnomalyList<{id: number; number: string; total: number; shares: number}>;
  // Import della contabilità: liquidazioni senza fattura, impegni importati senza contratto.
  accounting_liquidations_unmatched: AnomalyList<{id: string; number: string; date: string | null; amount: number; supplier_vat: string | null; commitment: string}>;
  accounting_commitments_without_contract: AnomalyList<{id: number; label: string}>;
  // Utenze con righe degli ultimi 365 giorni pagate su capitoli diversi dal loro.
  utilities_paid_on_other_chapters: AnomalyList<{id: number; utility_id: string; chapters: string; amount: number}>;
  // Utenze in carico il cui capitolo non si ricava dalla destinazione di spesa.
  utilities_destination_missing: AnomalyList<{id: number; utility_id: string; reason: DerivationReason}>;
  // Scaricamento automatico installato ma nessun caricamento riuscito da più di 2 giorni.
  accounting_import_stale: AnomalyList<{id: number; label: string}>;
  // Avvisi e-distribuzione non inoltrati negli ultimi 30 giorni.
  outage_notices_failed: AnomalyList<{id: number; subject: string; received_at: string | null; error: string | null}>;
  // Avvisi e-distribuzione accesi ma non letti da più di 2 ore.
  outage_notices_stale: AnomalyList<{id: number; label: string; last_success_at: string | null}>;
  // Capitoli con impegni che non basteranno nell'esercizio in corso (fabbisogno per tipo, dalla cache):
  // come coprire = impegnare il proprio «da impegnare», spostare da capitoli dello stesso tipo, variazione.
  chapters_commitments_short: AnomalyList<ChapterAnomaly & {
    missing: number;
    action: 'commit' | 'move' | 'variation';
    commitment_ids: number[];
  }>;
  // Capitoli dove l'ammanco previsto supera il «da impegnare»: serve la variazione di bilancio.
  chapters_variation_needed: AnomalyList<ChapterAnomaly & {missing: number; available: number}>;
  // Fatture con contratto che il ricalcolo lascia senza impegno (nessun impegno nell'esercizio o da scegliere a mano).
  invoices_without_commitment: AnomalyList<{id: number; number: string; date: string; contract_id: number; amount: number; reason: 'NO_COMMITMENTS' | 'AMBIGUOUS'}>;
  // Fatture dall'anno scorso senza righe e senza contratto: una voce per fornitore, count = fatture.
  invoices_without_attribution: AnomalyList<{id: number | null; supplier: string | null; count: number; amount: number; invoice_ids: number[]}>;
  // Liquidate con mandato non quietanzato da oltre 60 giorni, o senza mandato con fattura di oltre 120 giorni.
  invoices_liquidated_unpaid: AnomalyList<{id: number; number: string; date: string; amount: number; mandate_date: string | null}>;
  // Somma delle righe diversa dal totale oltre 1 €; imported = arrivata dalla PEC.
  invoices_total_mismatch: AnomalyList<{id: number; number: string; date: string; total: number; lines: number; imported: boolean}>;
}

// Non estende AbstractService: header Authorization messo a mano (nessun
// interceptor lo aggiunge, vedi CLAUDE.md).
@Injectable({providedIn: 'root'})
export class AnomaliesService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  get(): Observable<Anomalies> {
    return this.http.get<Anomalies>(`${environment.apiUrl}/anomalies`, {
      headers: new HttpHeaders({Authorization: `Bearer ${this.auth.getToken() || ''}`}),
    });
  }
}
