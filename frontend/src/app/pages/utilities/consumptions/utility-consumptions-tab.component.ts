import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, OnInit, Output} from '@angular/core';
import {MatDialog} from '@angular/material/dialog';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {HasRoleDirective} from '../../../core/directives/has-role.directive';
import {ToastService} from '../../../core/services/toast.service';
import {ConfirmDialogComponent, ConfirmDialogData} from '../../../core/components/confirm-dialog.component';
import {ConsumptionChartComponent} from './consumption-chart.component';
import {ConsumptionEditDialogComponent, ConsumptionEditDialogData} from './consumption-edit-dialog.component';
import {UtilityConsumptionService} from './utility-consumption.service';
import {bandsLabel, ConsumptionSummary, formatDateIt, formatQty, UtilityConsumption} from './consumption.model';

const SOURCE_LABEL: Record<UtilityConsumption['source'], string> = {
  MANUAL: 'Manuale', INVOICE: 'Fattura', IMPORT: 'Import', API: 'API',
};

@Component({
  selector: 'app-utility-consumptions-tab',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, HasRoleDirective, ConsumptionChartComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div style="display: flex; flex-direction: column; gap: 1.25rem; padding: 1rem 0;">
      @if (summary) {
        <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
          <div style="flex: 1 1 260px; border: 1px solid var(--app-border); border-radius: 6px; padding: 1rem;">
            <div style="color: var(--app-muted); font-size: 0.85rem;">Consumo effettivo ultimi 12 mesi</div>
            <div style="font-size: 1.5rem; font-weight: 600;">{{ formatQty(summary.actual_consumption, summary.unit) }}</div>
            <div style="color: var(--app-muted); font-size: 0.8rem;">
              Dal {{ formatDateIt(summary.window_start) }} al {{ formatDateIt(summary.window_end) }}
              · dati su {{ summary.coverage_days }}/365 giorni
              @if (summary.coverage_days < 365) { · valore parziale }
            </div>
          </div>
          <div style="flex: 1 1 260px; border: 1px solid var(--app-border); border-radius: 6px; padding: 1rem;">
            <div style="color: var(--app-muted); font-size: 0.85rem;">Consumo annuo stimato</div>
            <div style="font-size: 1.5rem; font-weight: 600;">{{ formatQty(summary.estimated_annual_consumption, summary.unit) }}</div>
            <span [style.background]="estimateBadge().bg" [style.color]="estimateBadge().fg"
                  style="display: inline-block; border-radius: 10px; padding: 1px 8px; font-size: 0.75rem;">
              {{ estimateBadge().text }}
            </span>
          </div>
        </div>

        @if (summary.gaps.length) {
          <div role="status" style="display: flex; gap: 0.5rem; align-items: flex-start; border-radius: 6px; padding: 0.75rem 1rem; background: var(--tone-warn-bg); color: var(--tone-warn-fg);">
            <mat-icon aria-hidden="true">warning</mat-icon>
            <div>
              <div style="font-weight: 600;">Periodi senza dati</div>
              <div style="font-size: 0.875rem;">
                @for (gap of summary.gaps; track gap.start; let last = $last) {
                  {{ gapLabel(gap) }}@if (!last) {; }
                }
              </div>
              <div style="font-size: 0.8rem;">Mancano bollette o letture: aggiungi le rilevazioni del periodo.</div>
            </div>
          </div>
        }

        <div>
          <div style="font-weight: 600; margin-bottom: 0.5rem;">{{ chartTitle }}</div>
          <app-consumption-chart [points]="summary.monthly" [unit]="summary.unit"></app-consumption-chart>
        </div>
      }

      <div>
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.5rem;">
          <span style="font-weight: 600;">Rilevazioni</span>
          <button mat-stroked-button type="button" (click)="openDialog()" [appHasRole]="['Admin','Operatore']">
            <mat-icon>add</mat-icon> Aggiungi rilevazione
          </button>
        </div>
        @if (rows.length === 0) {
          <p style="color: var(--app-muted);">Nessuna rilevazione inserita.</p>
        } @else {
          <table style="width: 100%; border-collapse: collapse; font-size: 0.875rem;">
            <thead>
              <tr style="text-align: left; border-bottom: 1px solid var(--app-border);">
                <th style="padding: 6px;">Data / periodo</th>
                <th style="padding: 6px;">Tipo</th>
                <th style="padding: 6px;">Matricola</th>
                <th style="padding: 6px; text-align: right;">Lettura</th>
                <th style="padding: 6px; text-align: right;">Consumo</th>
                @if (isElectric) {
                  <th style="padding: 6px;">Fasce</th>
                }
                <th style="padding: 6px;">Origine</th>
                <th style="padding: 6px;">Note</th>
                <th style="padding: 6px;"></th>
              </tr>
            </thead>
            <tbody>
              @for (row of rows; track row.id) {
                <tr style="border-bottom: 1px solid var(--app-surface-2);" [style.color]="row.superseded ? 'var(--app-muted)' : null">
                  <td style="padding: 6px;">
                    {{ row.kind === 'READING' ? formatDateIt(row.reading_date) : formatDateIt(row.period_start) + ' – ' + formatDateIt(row.period_end) }}
                  </td>
                  <td style="padding: 6px;">
                    {{ row.kind === 'READING' ? 'Lettura' : 'Periodo' }}
                    @if (row.is_estimated) {
                      <span style="display: inline-block; border-radius: 10px; padding: 1px 8px; font-size: 0.75rem; margin-left: 4px; background: var(--tone-warn-bg); color: var(--tone-warn-fg);"
                            [matTooltip]="row.superseded ? 'Superata dal dato reale: non conta nei consumi' : 'Valore stimato dal fornitore: conta finché non arriva il dato reale'">Stimata</span>
                    }
                    @if (row.superseded) {
                      <div style="font-size: 0.75rem;">Superata dal dato reale</div>
                    }
                  </td>
                  <td style="padding: 6px;">{{ row.meter_number ?? '' }}</td>
                  <td style="padding: 6px; text-align: right;">
                    {{ row.kind === 'READING' ? formatQty(row.reading_value) : '' }}
                    @if (row.kind === 'READING' && row.meter_constant && row.meter_constant !== 1) {
                      <div style="font-size: 0.75rem; color: var(--app-muted);"
                           matTooltip="Costante del contatore: consumo = differenza delle letture × costante">× {{ formatQty(row.meter_constant) }}</div>
                    }
                  </td>
                  <td style="padding: 6px; text-align: right;">
                    @if (row.superseded) {
                      <span matTooltip="Superata dal dato reale: non conta nei consumi">—</span>
                    } @else if (row.computed_consumption === null) {
                      <span style="color: var(--app-muted);" matTooltip="Nessun consumo calcolabile: prima lettura del contatore o lettura precedente di un contatore diverso">—</span>
                    } @else {
                      {{ formatQty(row.computed_consumption, summary?.unit) }}
                    }
                  </td>
                  @if (isElectric) {
                    <td style="padding: 6px; white-space: nowrap;">
                      <span [matTooltip]="row.kind === 'READING' ? 'Totalizzatori di fascia letti sul contatore' : 'Consumo del periodo per fascia'">{{ bandsLabel(row) }}</span>
                      @if (row.reactive_penalty) {
                        <mat-icon style="font-size: 18px; height: 18px; width: 18px; vertical-align: middle; color: var(--tone-warn-fg);"
                                  matTooltip="Penale per energia reattiva" aria-label="Penale per energia reattiva">bolt</mat-icon>
                      }
                    </td>
                  }
                  <td style="padding: 6px;">{{ sourceLabel[row.source] }}</td>
                  <td style="padding: 6px;">{{ row.notes ?? '' }}</td>
                  <td style="padding: 6px; white-space: nowrap; text-align: right;">
                    <button mat-icon-button type="button" (click)="openDialog(row)" [appHasRole]="['Admin','Operatore']" matTooltip="Modifica">
                      <mat-icon>edit</mat-icon>
                    </button>
                    <button mat-icon-button type="button" (click)="remove(row)" [appHasRole]="['Admin','Operatore']" matTooltip="Elimina">
                      <mat-icon>delete</mat-icon>
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </div>
    </div>
  `,
})
export class UtilityConsumptionsTabComponent implements OnInit {
  private service = inject(UtilityConsumptionService);
  private dialog = inject(MatDialog);
  private toast = inject(ToastService);

  @Input({required: true}) utilityId!: number;
  @Input() meterNumber: string | null = null;
  // Dal tipo dell'utenza (non dal riepilogo, che arriva dopo): fasce e penale reattiva.
  @Input() isElectric = false;
  @Output() summaryChanged = new EventEmitter<ConsumptionSummary>();

  readonly formatQty = formatQty;
  readonly formatDateIt = formatDateIt;
  readonly sourceLabel = SOURCE_LABEL;
  readonly bandsLabel = bandsLabel;

  summary: ConsumptionSummary | null = null;
  rows: UtilityConsumption[] = [];
  chartTitle = 'Andamento mensile';

  ngOnInit(): void {
    this.reload();
  }

  gapLabel(gap: {start: string; end: string}): string {
    return gap.start === gap.end
      ? formatDateIt(gap.start)
      : `${formatDateIt(gap.start)} – ${formatDateIt(gap.end)}`;
  }

  // Titolo dai mesi effettivamente coperti, non un numero fisso di mesi.
  private buildChartTitle(summary: ConsumptionSummary): string {
    const withData = summary.monthly.filter(p => p.covered_days > 0).map(p => p.month);
    const month = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
    if (!withData.length) return 'Andamento mensile (stima a 12 mesi)';
    const first = month(withData[0]);
    const last = month(withData[withData.length - 1]);
    const range = first === last ? `dati di ${first}` : `dati da ${first} a ${last}`;
    return `Andamento mensile (${range} + stima a 12 mesi)`;
  }

  estimateBadge(): {text: string; bg: string; fg: string} {
    const s = this.summary;
    if (!s) return {text: '', bg: 'transparent', fg: 'inherit'};
    if (s.estimated_source === 'MANUAL') {
      return s.estimated_valid_until && s.estimated_valid_until >= new Date().toISOString().slice(0, 10)
        ? {text: `Manuale — valida fino al ${formatDateIt(s.estimated_valid_until)}`, bg: 'var(--tone-warn-bg)', fg: 'var(--tone-warn-fg)'}
        : {text: 'Manuale — scaduta', bg: 'var(--tone-danger-bg)', fg: 'var(--tone-danger-fg)'};
    }
    if (s.estimated_source === 'HISTORY') return {text: 'Da storico', bg: 'var(--tone-ok-bg)', fg: 'var(--tone-ok-fg)'};
    return {text: 'Nessun dato', bg: 'var(--app-surface-2)', fg: 'light-dark(#374151, #d4d4d8)'};
  }

  openDialog(item?: UtilityConsumption): void {
    this.dialog.open<ConsumptionEditDialogComponent, ConsumptionEditDialogData, boolean>(ConsumptionEditDialogComponent, {
      width: '720px',
      maxWidth: '720px',
      data: {utilityId: this.utilityId, meterNumber: this.meterNumber, item, isElectric: this.isElectric},
    }).afterClosed().subscribe(saved => {
      if (saved) this.reload();
    });
  }

  remove(row: UtilityConsumption): void {
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      width: '350px',
      data: {title: 'Elimina rilevazione', message: 'Eliminare la rilevazione selezionata?', confirmLabel: 'Elimina', danger: true},
    }).afterClosed().subscribe(confirmed => {
      if (!confirmed) return;
      this.service.delete(row.id).subscribe({
        next: () => this.reload(),
        // Ricarica comunque: un errore dopo il salvataggio lascerebbe a
        // schermo una rilevazione già eliminata.
        error: err => {
          const message = err?.error?.message;
          this.toast.add({
            severity: 'error', summary: 'Rilevazione non eliminata',
            detail: Array.isArray(message) ? message.join(' ') : (message ?? ''),
          });
          this.reload();
        },
      });
    });
  }

  // Il riepilogo è sempre propagato al dialog, anche al primo caricamento:
  // la riga di tabella da cui è aperto il dialog può essere precedente al
  // ricalcolo notturno. Il dialog aggiorna solo i campi non toccati.
  private reload(): void {
    this.service.list(this.utilityId).subscribe({
      next: rows => this.rows = rows,
      error: err => console.error('Errore caricamento rilevazioni:', err),
    });
    this.service.summary(this.utilityId).subscribe({
      next: summary => {
        this.summary = summary;
        this.chartTitle = this.buildChartTitle(summary);
        this.summaryChanged.emit(summary);
      },
      error: err => console.error('Errore caricamento riepilogo consumi:', err),
    });
  }
}
