import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {Router} from '@angular/router';
import {MatExpansionModule} from '@angular/material/expansion';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatDialog} from '@angular/material/dialog';
import {ConfirmDialogComponent} from '../../core/components/confirm-dialog.component';
import {ToastService} from '../../core/services/toast.service';
import {AuthService} from '../../services/auth.service';
import {isEditorRole} from '../../core/components/entity-sheet/sheet-utils';
import {InvoicePatternsService} from '../invoice-import/invoice-patterns.service';
import {EntityNavigatorService} from '../../core/services/entity-navigator.service';
import {sinceDays} from '../../core/components/entity-sheet/sheet-utils';
import {Anomalies, AnomaliesService, DERIVATION_REASON_LABEL} from '../../core/services/anomalies.service';
import {forkJoin} from 'rxjs';
import {groupImportIssues, ImportIssueGroup, importIssueLabel} from '../invoice-import/import-issues';
import {formatEuro} from '../../core/helpers/number-format';

const formatDate = (iso: string | null): string => {
  if (!iso) return 'senza scadenza';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

// Elenco con la segnalazione corrispondente: ?signal=<chiave> lo filtra sugli stessi record.
const ANOMALY_LIST_ROUTE: Partial<Record<keyof Anomalies, string>> = {
  active_utilities_without_contract: '/utilities',
  active_utilities_without_cig_contract: '/utilities',
  utilities_with_overlapping_contracts: '/utilities',
  active_utilities_without_arera_category: '/utilities',
  active_gas_utilities_without_use_category: '/utilities',
  utilities_to_transfer: '/utilities',
  utilities_to_recover: '/utilities',
  utilities_to_decide: '/utilities',
  pending_activations: '/utilities',
  pending_cessations: '/utilities',
  utilities_with_uncommitted_chapter: '/utilities',
  active_utilities_without_chapter: '/utilities',
  utilities_paid_on_other_chapters: '/utilities',
  utilities_destination_missing: '/utilities',
  active_utilities_without_position: '/utilities',
  utilities_remote_meter_stale: '/utilities',
  utilities_duplicate_meter: '/utilities',
  contracts_without_cig: '/contracts',
  duplicate_cigs: '/contracts',
  contracts_draft_overdue: '/contracts',
  assets_without_classification: '/building',
  rented_assets_without_passive_contract: '/building',
  assets_without_cadastre: '/building',
  assets_without_mef_id: '/building',
  units_without_subordinate: '/building',
  plants_without_position: '/plants',
  plants_without_asset: '/plants',
  third_parties_without_identifier: '/third-parties',
  real_estate_contracts_without_assets: '/utilizer-grant',
  real_estate_contracts_without_parties: '/utilizer-grant',
  invoices_outside_supply_periods: '/invoices',
  invoice_lines_without_utility: '/invoices',
  invoice_sdi_outcome_discarded: '/invoices',
  invoices_shares_mismatch: '/invoices',
  invoices_without_commitment: '/invoices',
  invoices_without_attribution: '/invoices',
  invoices_total_mismatch: '/invoices',
  invoices_liquidated_unpaid: '/invoices',
  chapters_over_budget: '/budget-chapter',
  chapters_without_budget: '/budget-chapter',
  chapters_commitments_short: '/budget-chapter',
  chapters_variation_needed: '/budget-chapter',
};

// Anomalie raggruppate per area nei riquadri della dashboard.
const ANOMALY_GROUPS: Record<string, readonly (keyof Anomalies)[]> = {
  utilities: ['active_utilities_without_cig_contract', 'active_utilities_without_contract', 'active_utilities_without_arera_category', 'active_gas_utilities_without_use_category', 'utilities_remote_meter_stale', 'utilities_duplicate_meter', 'active_utilities_without_position', 'utilities_to_transfer', 'utilities_to_recover', 'utilities_to_decide', 'pending_activations', 'pending_cessations', 'utilities_with_overlapping_contracts', 'outage_notices_failed', 'outage_notices_stale'],
  contracts: ['contracts_without_cig', 'contracts_draft_overdue', 'duplicate_cigs', 'real_estate_contracts_without_assets', 'real_estate_contracts_without_parties', 'third_parties_without_identifier'],
  assets: ['assets_without_classification', 'rented_assets_without_passive_contract', 'assets_without_cadastre', 'assets_without_mef_id', 'units_without_subordinate', 'functions_without_mef_type', 'plants_without_asset', 'plants_without_position'],
  budget: ['chapters_over_budget', 'chapters_commitments_short', 'chapters_variation_needed', 'chapters_without_budget', 'active_utilities_without_chapter', 'utilities_with_uncommitted_chapter', 'utilities_paid_on_other_chapters', 'utilities_destination_missing', 'accounting_import_stale', 'accounting_liquidations_unmatched'],
  invoices: ['invoice_sdi_outcome_discarded', 'invoice_import_stalled', 'invoices_without_commitment', 'invoices_shares_mismatch', 'invoices_total_mismatch', 'invoices_without_attribution', 'invoices_liquidated_unpaid', 'invoices_outside_supply_periods', 'invoice_lines_without_utility', 'invoice_import_pending', 'invoice_patterns_unknown', 'invoice_import_issues'],
};

// Anomalie dei dati contrattuali. Regola: un contratto senza CIG (e non
// escluso) è di fatto inesistente.
@Component({
  selector: 'app-anomalies-card',
  standalone: true,
  imports: [MatExpansionModule, MatButtonModule, MatIconModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div>
      <p class="list-subtitle an-sub">Dati incompleti o incoerenti, per area: un clic mostra gli elementi, ognuno apre la sua scheda; l’icona ↗ apre l’elenco filtrato. In rosso le urgenti, in arancione i dati da completare.
        Un contratto di fornitura senza CIG, e non escluso, è considerato inesistente.</p>
        @if (!data) {
          <p style="color: var(--app-muted);">Caricamento…</p>
        } @else {
          @if (!hasAnomalies()) {
            <p class="no-anomalies">Nessuna anomalia: i dati sono in ordine.</p>
          }
          <div class="an-grid">
            @if (groupTotal('utilities') > 0) {
            <section class="an-group">
              <h3 class="an-title"><mat-icon aria-hidden="true">bolt</mat-icon>Utenze<span class="an-total">{{ groupTotal('utilities') }}</span></h3>
              <mat-accordion multi displayMode="flat">
                @if (data.active_utilities_without_cig_contract.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count" [class.zero]="data.active_utilities_without_cig_contract.count === 0">{{ data.active_utilities_without_cig_contract.count }}</span>
                      Utenze attive coperte solo da contratti di fornitura senza CIG
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('active_utilities_without_cig_contract')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.active_utilities_without_cig_contract.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }} · {{ u.contracts }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.active_utilities_without_contract.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count" [class.zero]="data.active_utilities_without_contract.count === 0">{{ data.active_utilities_without_contract.count }}</span>
                      Utenze attive senza contratto di fornitura valido
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('active_utilities_without_contract')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.active_utilities_without_contract.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.active_utilities_without_arera_category.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.active_utilities_without_arera_category.count === 0">{{ data.active_utilities_without_arera_category.count }}</span>
                      Utenze attive senza tipologia ARERA
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('active_utilities_without_arera_category')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.active_utilities_without_arera_category.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.active_gas_utilities_without_use_category.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.active_gas_utilities_without_use_category.count === 0">{{ data.active_gas_utilities_without_use_category.count }}</span>
                      Utenze gas attive senza categoria d'uso
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('active_gas_utilities_without_use_category')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.active_gas_utilities_without_use_category.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.utilities_remote_meter_stale.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.utilities_remote_meter_stale.count }}</span>
                      Contatori teleletti senza letture da oltre 60 giorni
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('utilities_remote_meter_stale')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.utilities_remote_meter_stale.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }} · {{ u.last_reading ? 'ultima lettura ' + fmt(u.last_reading) : 'nessuna lettura' }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.utilities_duplicate_meter.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.utilities_duplicate_meter.count }}</span>
                      Stessa matricola su più utenze
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('utilities_duplicate_meter')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.utilities_duplicate_meter.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · matricola {{ u.meter }} · anche su {{ u.others }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.active_utilities_without_position.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.active_utilities_without_position.count === 0">{{ data.active_utilities_without_position.count }}</span>
                      Utenze attive senza posizione
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('active_utilities_without_position')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.active_utilities_without_position.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.utilities_to_transfer.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.utilities_to_transfer.count === 0">{{ data.utilities_to_transfer.count }}</span>
                      Utenze da volturare
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('utilities_to_transfer')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.utilities_to_transfer.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }} · {{ sinceDays(u.pending_days) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.utilities_to_recover.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.utilities_to_recover.count === 0">{{ data.utilities_to_recover.count }}</span>
                      Utenze da reintestare al Comune
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('utilities_to_recover')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.utilities_to_recover.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }} · {{ sinceDays(u.pending_days) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.utilities_to_decide.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.utilities_to_decide.count }}</span>
                      Utenze da decidere (contratti immobiliari)
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('utilities_to_decide')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.utilities_to_decide.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }} · {{ sinceDays(u.pending_days) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.pending_activations.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.pending_activations.count }}</span>
                      Attivazioni in sospeso
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('pending_activations')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.pending_activations.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }} · {{ sinceDays(u.pending_days) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.pending_cessations.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.pending_cessations.count }}</span>
                      Cessazioni in sospeso
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('pending_cessations')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.pending_cessations.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }} · {{ sinceDays(u.pending_days) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.utilities_with_overlapping_contracts.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count" [class.zero]="data.utilities_with_overlapping_contracts.count === 0">{{ data.utilities_with_overlapping_contracts.count }}</span>
                      Utenze con contratti di fornitura sovrapposti
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('utilities_with_overlapping_contracts')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.utilities_with_overlapping_contracts.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }} · {{ u.contracts }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.outage_notices_failed.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count">{{ data.outage_notices_failed.count }}</span>
                      Avvisi e-distribuzione non inoltrati
                    </mat-panel-title>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (o of data.outage_notices_failed.items; track o.id) {
                      <li (click)="openOutageNotices()">{{ o.subject }}{{ o.received_at ? ' del ' + dateTimeIt(o.received_at) : '' }}{{ o.error ? ' · ' + o.error : '' }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.outage_notices_stale.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count">{{ data.outage_notices_stale.count }}</span>
                      Avvisi e-distribuzione fermi
                    </mat-panel-title>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (s of data.outage_notices_stale.items; track s.id) {
                      <li (click)="openOutageNotices()">{{ s.label }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
              </mat-accordion>
            </section>
            }
            @if (groupTotal('contracts') > 0) {
            <section class="an-group">
              <h3 class="an-title"><mat-icon aria-hidden="true">description</mat-icon>Contratti e soggetti<span class="an-total">{{ groupTotal('contracts') }}</span></h3>
              <mat-accordion multi displayMode="flat">
                @if (data.contracts_without_cig.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count" [class.zero]="data.contracts_without_cig.count === 0">{{ data.contracts_without_cig.count }}</span>
                      Contratti di fornitura senza CIG
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('contracts_without_cig')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (c of data.contracts_without_cig.items; track c.id) {
                      <li (click)="openContract(c.id)">
                        #{{ c.id }} {{ c.supplier ?? '?' }}{{ c.agreement ? ' – ' + c.agreement : '' }} · {{ fmt(c.supply_expiry_date) }} · {{ c.utilities }} {{ c.utilities === 1 ? 'utenza' : 'utenze' }}
                      </li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.contracts_draft_overdue.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count">{{ data.contracts_draft_overdue.count }}</span>
                      Ordini in bozza scaduti (da emettere o eliminare)
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('contracts_draft_overdue')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (c of data.contracts_draft_overdue.items; track c.id) {
                      <li (click)="openContract(c.id)">#{{ c.id }} · {{ c.cig_contract || 'senza CIG' }} · previsto dal {{ dateIt(c.supply_start_date) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.duplicate_cigs.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count" [class.zero]="data.duplicate_cigs.count === 0">{{ data.duplicate_cigs.count }}</span>
                      CIG duplicati
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('duplicate_cigs')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (d of data.duplicate_cigs.items; track d.cig) {
                      <li>
                        {{ d.cig }} ·
                        @for (id of d.contracts; track id) {
                          <a href="javascript:void(0)" (click)="openContract(id)" style="margin-right: 0.5rem;">#{{ id }}</a>
                        }
                      </li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.real_estate_contracts_without_assets.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.real_estate_contracts_without_assets.count === 0">{{ data.real_estate_contracts_without_assets.count }}</span>
                      Contratti immobiliari senza immobile
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('real_estate_contracts_without_assets')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (c of data.real_estate_contracts_without_assets.items; track c.id) {
                      <li>
                        <a href="javascript:void(0)" (click)="openRealEstateContract(c.id)">#{{ c.id }}</a>
                        {{ c.counterparty ?? '' }}{{ c.subject ? ' · ' + c.subject : '' }}
                      </li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.real_estate_contracts_without_parties.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.real_estate_contracts_without_parties.count === 0">{{ data.real_estate_contracts_without_parties.count }}</span>
                      Contratti immobiliari senza parti
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('real_estate_contracts_without_parties')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (c of data.real_estate_contracts_without_parties.items; track c.id) {
                      <li>
                        <a href="javascript:void(0)" (click)="openRealEstateContract(c.id)">#{{ c.id }}</a>
                        {{ c.subject ?? '' }}
                      </li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.third_parties_without_identifier.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.third_parties_without_identifier.count === 0">{{ data.third_parties_without_identifier.count }}</span>
                      Soggetti senza P.IVA o codice fiscale
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('third_parties_without_identifier')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (p of data.third_parties_without_identifier.items; track p.id) {
                      <li>
                        <a href="javascript:void(0)" (click)="openThirdParty(p.id)">{{ p.name }}</a>
                      </li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
              </mat-accordion>
            </section>
            }
            @if (groupTotal('assets') > 0) {
            <section class="an-group">
              <h3 class="an-title"><mat-icon aria-hidden="true">apartment</mat-icon>Patrimonio e impianti<span class="an-total">{{ groupTotal('assets') }}</span></h3>
              <mat-accordion multi displayMode="flat">
                @if (data.assets_without_classification.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.assets_without_classification.count === 0">{{ data.assets_without_classification.count }}</span>
                      Immobili senza natura o funzione
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('assets_without_classification')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (a of data.assets_without_classification.items; track a.id) {
                      <li (click)="openAsset(a.id)">{{ a.asset_name }} · manca {{ a.missing }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.rented_assets_without_passive_contract.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.rented_assets_without_passive_contract.count }}</span>
                      Immobili non di proprietà senza contratto passivo attivo
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('rented_assets_without_passive_contract')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (a of data.rented_assets_without_passive_contract.items; track a.id) {
                      <li (click)="openAsset(a.id)">{{ a.asset_name }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.assets_without_cadastre.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.assets_without_cadastre.count }}</span>
                      Immobili di proprietà senza unità catastali
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('assets_without_cadastre')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (a of data.assets_without_cadastre.items; track a.id) {
                      <li (click)="openAsset(a.id)">{{ a.asset_name }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.assets_without_mef_id.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.assets_without_mef_id.count }}</span>
                      Fabbricati di proprietà senza Id MEF
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('assets_without_mef_id')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (a of data.assets_without_mef_id.items; track a.id) {
                      <li (click)="openAsset(a.id)">{{ a.asset_name }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.units_without_subordinate.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.units_without_subordinate.count }}</span>
                      Subalterno da assegnare (immobili con stessi via, civico, foglio e particella)
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('units_without_subordinate')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (a of data.units_without_subordinate.items; track a.id) {
                      <li (click)="openAsset(a.id)">{{ a.asset_name }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.functions_without_mef_type.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.functions_without_mef_type.count }}</span>
                      Funzioni immobile senza tipologia MEF
                    </mat-panel-title>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (a of data.functions_without_mef_type.items; track a.id) {
                      <li (click)="openAssetFunction(a.id)">{{ a.name }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.plants_without_asset.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.plants_without_asset.count === 0">{{ data.plants_without_asset.count }}</span>
                      Ascensori, antincendio e termici senza immobile
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('plants_without_asset')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (p of data.plants_without_asset.items; track p.id) {
                      <li>
                        <a href="javascript:void(0)" (click)="openPlant(p.id)">{{ p.code }}</a> {{ p.name }}
                      </li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.plants_without_position.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.plants_without_position.count === 0">{{ data.plants_without_position.count }}</span>
                      Impianti senza posizione
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('plants_without_position')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (p of data.plants_without_position.items; track p.id) {
                      <li>
                        <a href="javascript:void(0)" (click)="openPlant(p.id)">{{ p.code }}</a> {{ p.name }}
                      </li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
              </mat-accordion>
            </section>
            }
            @if (groupTotal('budget') > 0) {
            <section class="an-group">
              <h3 class="an-title"><mat-icon aria-hidden="true">account_balance</mat-icon>Bilancio<span class="an-total">{{ groupTotal('budget') }}</span></h3>
              <mat-accordion multi displayMode="flat">
                @if (data.chapters_over_budget.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count">{{ data.chapters_over_budget.count }}</span>
                      Capitoli oltre l'assestato dell'anno
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('chapters_over_budget')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (c of data.chapters_over_budget.items; track c.id) {
                      <li (click)="openChapter(c.id)">{{ c.chapter }} · assestato {{ eur(c.adjusted_budget) }} · impegnato {{ eur(c.committed) }} · fatturato {{ eur(c.invoiced) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.chapters_commitments_short.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count">{{ data.chapters_commitments_short.count }}</span>
                      Capitoli con impegni che non basteranno
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('chapters_commitments_short')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (c of data.chapters_commitments_short.items; track c.id) {
                      <li (click)="openChapter(c.id)">{{ c.chapter }} · mancano {{ eur(c.missing) }} · {{ forecastAction[c.action] }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.chapters_variation_needed.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count">{{ data.chapters_variation_needed.count }}</span>
                      Capitoli da variare
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('chapters_variation_needed')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (c of data.chapters_variation_needed.items; track c.id) {
                      <li (click)="openChapter(c.id)">{{ c.chapter }} · mancano {{ eur(c.missing) }} · da impegnare {{ eur(c.available) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.chapters_without_budget.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.chapters_without_budget.count }}</span>
                      Capitoli usati senza assestato dell'anno
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('chapters_without_budget')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (c of data.chapters_without_budget.items; track c.id) {
                      <li (click)="openChapter(c.id)">{{ c.chapter }} · {{ c.description }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.active_utilities_without_chapter.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.active_utilities_without_chapter.count }}</span>
                      Utenze attive senza capitolo di spesa
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('active_utilities_without_chapter')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.active_utilities_without_chapter.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ u.type }}{{ u.contracts ? ' · ' + u.contracts : '' }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.utilities_with_uncommitted_chapter.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.utilities_with_uncommitted_chapter.count === 0">{{ data.utilities_with_uncommitted_chapter.count }}</span>
                      Utenze con capitolo non impegnato sul contratto di fornitura
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('utilities_with_uncommitted_chapter')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.utilities_with_uncommitted_chapter.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · capitolo {{ u.chapter }} · {{ u.contracts }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.utilities_paid_on_other_chapters.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.utilities_paid_on_other_chapters.count }}</span>
                      Utenze pagate su altri capitoli (ultimi 12 mesi)
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('utilities_paid_on_other_chapters')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.utilities_paid_on_other_chapters.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ eur(u.amount) }} su {{ u.chapters }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.utilities_destination_missing.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.utilities_destination_missing.count }}</span>
                      Utenze senza capitolo dalla destinazione
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('utilities_destination_missing')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.utilities_destination_missing.items; track u.id) {
                      <li (click)="openUtility(u.id)">{{ u.utility_id }} · {{ reasonLabel[u.reason] }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.accounting_import_stale.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count">{{ data.accounting_import_stale.count }}</span>
                      Contabilità non aggiornata
                    </mat-panel-title>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (s of data.accounting_import_stale.items; track s.id) {
                      <li (click)="openAccountingImport()">{{ s.label }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.accounting_liquidations_unmatched.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.accounting_liquidations_unmatched.count }}</span>
                      Fatture pagate dalla ragioneria non trovate
                    </mat-panel-title>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list plain">
                    @for (d of data.accounting_liquidations_unmatched.items; track d.id) {
                      <li>{{ d.number }}{{ d.date ? ' del ' + dateIt(d.date) : '' }} · {{ eur(d.amount) }} · impegno {{ d.commitment }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
              </mat-accordion>
            </section>
            }
            @if (groupTotal('invoices') > 0) {
            <section class="an-group">
              <h3 class="an-title"><mat-icon aria-hidden="true">receipt_long</mat-icon>Fatture<span class="an-total">{{ groupTotal('invoices') }}</span></h3>
              <mat-accordion multi displayMode="flat">
                @if (data.invoice_sdi_outcome_discarded.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count">{{ data.invoice_sdi_outcome_discarded.count }}</span>
                      Fatture con esito scartato dallo SDI
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('invoice_sdi_outcome_discarded')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (d of data.invoice_sdi_outcome_discarded.items; track d.invoice_id) {
                      <li (click)="openInvoice(d.invoice_id)">{{ d.number }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoice_import_stalled.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count">{{ data.invoice_import_stalled.count }}</span>
                      Import fatture fermo
                    </mat-panel-title>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (s of data.invoice_import_stalled.items; track $index) {
                      <li (click)="openInvoiceImport()">
                        Ultimo giro riuscito: {{ s.last_success_at ? dateTimeIt(s.last_success_at) : 'mai' }}{{ s.last_error ? ' · ' + s.last_error : '' }}
                      </li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoices_without_commitment.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.invoices_without_commitment.count }}</span>
                      Fatture con contratto senza impegno
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('invoices_without_commitment')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (d of data.invoices_without_commitment.items; track d.id) {
                      <li (click)="openInvoice(d.id)">{{ d.number }} · {{ eur(d.amount) }} · {{ d.reason === 'NO_COMMITMENTS' ? 'il contratto non ha impegni nell'esercizio' : 'impegni su più capitoli: da scegliere a mano' }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoices_shares_mismatch.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.invoices_shares_mismatch.count }}</span>
                      Fatture con quote d'impegno che non tornano col totale
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('invoices_shares_mismatch')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (d of data.invoices_shares_mismatch.items; track d.id) {
                      <li (click)="openInvoice(d.id)">{{ d.number }} · quote {{ eur(d.shares) }} su {{ eur(d.total) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoices_total_mismatch.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.invoices_total_mismatch.count }}</span>
                      Fatture con totale diverso dalla somma delle righe
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('invoices_total_mismatch')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (d of data.invoices_total_mismatch.items; track d.id) {
                      <li (click)="openInvoice(d.id)">{{ d.number }} · totale {{ eur(d.total) }}, righe {{ eur(d.lines) }}{{ d.imported ? ' · dalla PEC: controlla il pattern' : '' }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoices_without_attribution.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.invoices_without_attribution.count }}</span>
                      Fatture senza righe né contratto (dall’anno scorso)
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('invoices_without_attribution')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (g of data.invoices_without_attribution.items; track $index) {
                      <li (click)="g.id ? openThirdParty(g.id) : viewList('invoices_without_attribution')">{{ g.supplier || 'Fornitore non indicato' }} · {{ g.count }} {{ g.count === 1 ? 'fattura' : 'fatture' }} · {{ eur(g.amount) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoices_liquidated_unpaid.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.invoices_liquidated_unpaid.count }}</span>
                      Fatture liquidate e non pagate
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('invoices_liquidated_unpaid')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (d of data.invoices_liquidated_unpaid.items; track d.id) {
                      <li (click)="openInvoice(d.id)">{{ d.number }} del {{ dateIt(d.date) }} · {{ eur(d.amount) }} · {{ d.mandate_date ? 'mandato del ' + dateIt(d.mandate_date) + ' senza quietanza' : 'nessun mandato' }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoices_outside_supply_periods.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.invoices_outside_supply_periods.count === 0">{{ data.invoices_outside_supply_periods.count }}</span>
                      Fatture fuori dai periodi di attività (ultimi 12 mesi)
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('invoices_outside_supply_periods')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (a of data.invoices_outside_supply_periods.items; track a.invoice_id + '-' + a.utility_id) {
                      <li (click)="openInvoice(a.invoice_id)">{{ a.number }} del {{ dateIt(a.invoice_date) }} · {{ a.utility_code }}{{ a.period ? ' · ' + a.period : '' }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoice_lines_without_utility.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn" [class.zero]="data.invoice_lines_without_utility.count === 0">{{ data.invoice_lines_without_utility.count }}</span>
                      Righe fattura senza utenza
                    </mat-panel-title>
                    <button mat-icon-button type="button" class="an-view" matTooltip="Apri l'elenco filtrato"
                            aria-label="Apri l'elenco filtrato" (click)="$event.stopPropagation(); viewList('invoice_lines_without_utility')">
                      <mat-icon>open_in_new</mat-icon>
                    </button>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (r of data.invoice_lines_without_utility.items; track $index) {
                      <li (click)="openInvoice(r.invoice_id)">{{ r.number }} · {{ r.supply_code || 'senza codice' }} · {{ eur(r.amount) }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoice_import_pending.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.invoice_import_pending.count }}</span>
                      Fatture PEC in attesa di import
                    </mat-panel-title>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list plain">
                    @for (p of data.invoice_import_pending.items; track p.id) {
                      <li>{{ p.supplier || 'Fornitore' }} · {{ p.number }}{{ p.date ? ' del ' + dateIt(p.date) : '' }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoice_patterns_unknown.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ data.invoice_patterns_unknown.count }}</span>
                      Fornitori con fatture senza pattern
                    </mat-panel-title>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    @for (u of data.invoice_patterns_unknown.items; track u.supplier_id) {
                      <li (click)="openPatternEditor(u.message_id)">{{ u.supplier }} · {{ u.count }} {{ u.count === 1 ? 'fattura' : 'fatture' }}</li>
                    }
                  </ul>
                </mat-expansion-panel>
                }
                @if (data.invoice_import_issues.count > 0) {
                <mat-expansion-panel>
                  <mat-expansion-panel-header>
                    <mat-panel-title>
                      <span class="anomaly-count warn">{{ issueGroups(data.invoice_import_issues.items).length }}</span>
                      Differenze trovate dall'import fatture
                    </mat-panel-title>
                  </mat-expansion-panel-header>
                  <ul class="anomaly-list">
                    <!-- Stessa causa su più fatture: una voce, con le fatture contate. -->
                    @for (g of issueGroups(data.invoice_import_issues.items); track g.key) {
                      @let d = g.items[0];
                      @if (d.type === 'PDF_DATA_MISSING' || d.type === 'READING_DECREASING' || d.type === 'PATTERN_AMBIGUOUS') {
                        <!-- PDF o pattern da controllare nell'editor; caso isolato: si silenzia. -->
                        <li (click)="openPatternEditor(d.message_id)">
                          {{ issueLabel(d.type) }} · {{ issueWhere(g) }} · {{ d.detail }}
                          @if (canEdit) {
                            <button mat-icon-button class="mute-button" matTooltip="Silenzia: dati registrati a mano"
                                    aria-label="Silenzia la segnalazione" (click)="$event.stopPropagation(); muteIssue(issueIds(g))">
                              <mat-icon>notifications_off</mat-icon>
                            </button>
                          }
                        </li>
                      } @else {
                        <li (click)="d.utility_id ? openUtility(d.utility_id) : d.invoice_id ? openInvoice(d.invoice_id) : openInvoiceImport()">
                          {{ issueLabel(d.type) }} · {{ issueWhere(g) }} · {{ d.detail }}
                          @if (canEdit && d.type === 'UTILITY_NOT_ACTIVE') {
                            <!-- Bolletta di chiusura o conguaglio legittimo: si silenzia. -->
                            <button mat-icon-button class="mute-button" matTooltip="Silenzia: fattura verificata"
                                    aria-label="Silenzia la segnalazione" (click)="$event.stopPropagation(); muteIssue(issueIds(g))">
                              <mat-icon>notifications_off</mat-icon>
                            </button>
                          }
                        </li>
                      }
                    }
                  </ul>
                </mat-expansion-panel>
                }
              </mat-accordion>
            </section>
            }
          </div>
        }
    </div>
  `,
  styles: [`
    .an-sub { margin: -0.25rem 0 0.75rem; }
    .no-anomalies { margin: 0.5rem 0; color: light-dark(#15803d, #86efac); }
    .anomaly-count { display: inline-block; min-width: 2.25rem; text-align: center; margin-right: 0.75rem;
      padding: 1px 8px; border-radius: 10px; background: var(--tone-danger-bg); color: var(--tone-danger-fg); font-weight: 600; }
    .anomaly-count.zero { background: var(--tone-ok-bg); color: var(--tone-ok-fg); }
    .anomaly-count.warn { background: var(--tone-warn-bg); color: var(--tone-warn-fg); }
    .an-grid { columns: 2 420px; column-gap: 1rem; }
    .an-grid > .an-group { break-inside: avoid; margin-bottom: 1rem; }
    .an-group { border: 1px solid var(--app-border); border-radius: 8px; overflow: hidden; background: var(--app-surface); }
    .an-title { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 14px; font-size: 0.95rem;
      font-weight: 600; border-bottom: 1px solid var(--app-border); }
    .an-title mat-icon { font-size: 20px; width: 20px; height: 20px; color: var(--app-muted); }
    .an-total { margin-left: auto; color: var(--app-muted); font-size: 0.8rem; font-weight: 500;
      font-variant-numeric: tabular-nums; }
    .an-group mat-accordion { --mat-expansion-header-collapsed-state-height: 36px;
      --mat-expansion-header-expanded-state-height: 40px; --mat-expansion-container-shape: 0; }
    .an-group mat-expansion-panel { box-shadow: none !important; background: transparent; border-bottom: 1px solid var(--app-surface-2); }
    .an-group mat-expansion-panel:last-child { border-bottom: 0; }
    .an-group mat-panel-title { font-size: 0.85rem; }
    .an-view { width: 32px; height: 32px; padding: 4px; margin-right: 4px; color: var(--app-muted); --mat-icon-button-state-layer-size: 32px; }
    .an-view mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .an-group .anomaly-count { min-width: 2.5rem; margin-right: 0.6rem; font-size: 0.8rem; }
    .anomaly-list { max-height: 40vh; overflow-y: auto; margin: 0; padding-left: 1.25rem; font-size: 0.875rem; }
    .anomaly-list li { cursor: pointer; padding: 2px 0; }
    .anomaly-list li:hover { text-decoration: underline; }
    .anomaly-list.plain li { cursor: default; }
    .mute-button { width: 28px; height: 28px; padding: 2px; vertical-align: middle; }
    .mute-button mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .anomaly-list.plain li:hover { text-decoration: none; }
  `],
})
export class AnomaliesCardComponent implements OnInit {
  private service = inject(AnomaliesService);
  private router = inject(Router);
  private navigator = inject(EntityNavigatorService);
  private dialog = inject(MatDialog);
  private toast = inject(ToastService);
  private patterns = inject(InvoicePatternsService);
  readonly canEdit = isEditorRole(inject(AuthService).getCurrentUser()?.role);

  data: Anomalies | null = null;

  // Le anomalie a zero non si mostrano: se sono tutte a zero, un messaggio.
  hasAnomalies(): boolean {
    return !!this.data && Object.values(this.data).some(a => a.count > 0);
  }
  readonly fmt = formatDate;
  readonly sinceDays = sinceDays;

  // Il clic su un elemento apre la scheda; per andare all'elenco serve il pulsante dedicato.
  viewList(key: keyof Anomalies): void {
    const route = ANOMALY_LIST_ROUTE[key];
    if (route) this.router.navigate([route], {queryParams: {signal: key}});
  }

  // Totale di un riquadro: il riquadro senza anomalie non si mostra.
  groupTotal(group: string): number {
    if (!this.data) return 0;
    const data = this.data;
    return (ANOMALY_GROUPS[group] ?? []).reduce((sum, k) => sum + (data[k]?.count ?? 0), 0);
  }

  // Tutte le anomalie: la somma a mano dimenticava quelle aggiunte via via.
  get total(): number {
    if (!this.data) return 0;
    return Object.values(this.data).reduce((sum, a) => sum + a.count, 0);
  }

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.service.get().subscribe({
      next: data => this.data = data,
      error: err => console.error('Errore caricamento anomalie:', err),
    });
  }


  openContract(id: number): void {
    this.navigator.openSupplyContract(id).subscribe(saved => {
      if (saved) this.load();
    });
  }



  openPlant(id: number): void {
    this.navigator.openPlant(id).subscribe(() => this.load());
  }

  openAsset(id: number): void {
    this.navigator.openAsset(id).subscribe(saved => {
      if (saved) this.load();
    });
  }

  openThirdParty(id: number): void {
    this.navigator.openThirdParty(id).subscribe(saved => {
      if (saved) this.load();
    });
  }

  openAssetFunction(id: number): void {
    this.navigator.openAssetFunction(id).subscribe(saved => {
      if (saved) this.load();
    });
  }

  openRealEstateContract(id: number): void {
    this.navigator.openGrant(id).subscribe(saved => {
      if (saved) this.load();
    });
  }

  openInvoice(id: number): void {
    this.navigator.openInvoice(id).subscribe(saved => {
      if (saved) this.load();
    });
  }

  dateTimeIt(iso: string): string {
    return new Date(iso).toLocaleString('it-IT', {dateStyle: 'short', timeStyle: 'short'});
  }

  dateIt(iso: string): string {
    return iso.split('-').reverse().join('/');
  }

  readonly reasonLabel = DERIVATION_REASON_LABEL;

  eur(n: number): string {
    return formatEuro(n);
  }

  // Come coprire l'ammanco del capitolo (piano del fabbisogno per tipo).
  readonly forecastAction: Record<'commit' | 'move' | 'variation', string> = {
    commit: 'da impegnare',
    move: 'da spostare da altri capitoli',
    variation: 'serve una variazione',
  };

  openChapter(id: number): void {
    this.navigator.openBudgetChapter(id).subscribe(() => this.load());
  }

  issueLabel = importIssueLabel;

  // Raggruppate una volta per risposta (stesso array = stessi gruppi).
  private groupedFrom: unknown = null;
  private grouped: ImportIssueGroup<Anomalies['invoice_import_issues']['items'][number]>[] = [];
  issueGroups(items: Anomalies['invoice_import_issues']['items']) {
    if (items !== this.groupedFrom) {
      this.groupedFrom = items;
      this.grouped = groupImportIssues(items);
    }
    return this.grouped;
  }

  issueWhere(g: ImportIssueGroup<{number: string | null}>): string {
    const where = g.items.length > 1 ? `${g.items.length} fatture` : (g.items[0].number || 'senza fattura');
    return g.pattern ? `${where} (pattern ${g.pattern})` : where;
  }

  issueIds(g: ImportIssueGroup<{id: number}>): number[] {
    return g.items.map((i) => i.id);
  }

  muteIssue(ids: number[]): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Silenziare la segnalazione?',
          message: ids.length > 1
            ? `Non comparirà più per queste ${ids.length} fatture, anche se vengono rielaborate. Usala quando i dati sono stati registrati a mano.`
            : 'Non comparirà più per questa fattura, anche se viene rielaborata. Usala quando i dati sono stati registrati a mano.',
          confirmLabel: 'Silenzia',
        },
      })
      .afterClosed()
      .subscribe(ok => {
        if (!ok) return;
        forkJoin(ids.map((id) => this.patterns.muteIssue(id))).subscribe({
          next: () => this.load(),
          error: err => this.toast.add({severity: 'error', summary: 'Errore', detail: err?.error?.message ?? 'Segnalazione non silenziata.'}),
        });
      });
  }

  openPatternEditor(messageId: number): void {
    this.router.navigate(['/invoice-import/editor', messageId]);
  }

  openInvoiceImport(): void {
    this.router.navigate(['/invoice-import']);
  }

  openAccountingImport(): void {
    this.router.navigate(['/accounting-import']);
  }

  openOutageNotices(): void {
    this.router.navigate(['/outage-notices']);
  }

  openUtility(id: number): void {
    this.navigator.openUtility(id).subscribe(saved => {
      if (saved) this.load();
    });
  }
}
