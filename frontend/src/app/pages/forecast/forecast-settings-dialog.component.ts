import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MAT_DIALOG_DATA, MatDialogModule, MatDialogRef} from '@angular/material/dialog';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatInputModule} from '@angular/material/input';
import {ToastService} from '../../core/services/toast.service';
import {eur, priceText, TAB_LABEL, unitLabel} from './forecast.helpers';
import type {CurrentRow, ForecastHardType, TypeView} from './forecast.model';
import {ForecastService} from './forecast.service';

// Parametri del fabbisogno (Admin/Operatore): per il tipo costo unitario a
// mano e aumento delle bollette; per i capitoli con canone canone annuo a mano
// e aumento del canone. Ogni campo si salva da solo; alla chiusura la pagina
// riceve l'ultima vista.
@Component({
  selector: 'app-forecast-settings-dialog',
  standalone: true,
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <h2 mat-dialog-title>Parametri · {{ tabLabel[view.hard_type] }}</h2>
    <mat-dialog-content>
      <div class="fs">
        @if (hardType) {
          <h3>Bollette</h3>
          <div class="fs-row">
            <mat-form-field subscriptSizing="dynamic" class="fs-field">
              <mat-label>Costo unitario a mano ({{ unit }})</mat-label>
              <input #price matInput type="number" min="0" step="0.0001" [value]="view.setting.unit_price ?? ''"
                     [placeholder]="proposed" (change)="saveType(price.value, increase.value)">
            </mat-form-field>
            <span class="fs-muted">Dalle bollette: {{ proposed }}</span>
            @if (view.setting.unit_price !== null) {
              <button mat-stroked-button type="button" [disabled]="busy" (click)="saveType('', increase.value)">Torna al proposto</button>
            }
          </div>
          <mat-form-field subscriptSizing="dynamic" class="fs-field">
            <mat-label>Aumento bollette anno prossimo (%)</mat-label>
            <input #increase matInput type="number" step="0.5" [value]="view.setting.increase_pct ?? ''"
                   (change)="saveType(price.value, increase.value)">
          </mat-form-field>
        }
        @if (feeRows.length) {
          <h3>Canoni</h3>
          @for (r of feeRows; track r.chapter_id) {
            <div class="fs-fee">
              <div class="fs-label">{{ r.label }}@if (r.fee?.ended) { <span class="fs-muted">· finito</span> }</div>
              <div class="fs-row">
                <mat-form-field subscriptSizing="dynamic" class="fs-field">
                  <mat-label>Canone annuo a mano (€)</mat-label>
                  <input #annual matInput type="number" min="0" step="1" [value]="r.fee?.manual ? r.fee?.annual : ''"
                         [placeholder]="eur(r.fee?.annual)" (change)="saveFee(r, annual.value, feeInc.value)">
                </mat-form-field>
                <mat-form-field subscriptSizing="dynamic" class="fs-field fs-field--short">
                  <mat-label>Aumento canone (%)</mat-label>
                  <input #feeInc matInput type="number" step="0.5" [value]="r.fee?.increase_pct ?? ''"
                         (change)="saveFee(r, annual.value, feeInc.value)">
                </mat-form-field>
                <span class="fs-muted">
                  @if (r.fee?.manual) { a mano } @else { dalle fatture: {{ eur(r.fee?.annual) }} }
                </span>
              </div>
            </div>
          }
        }
        @if (!hardType && !feeRows.length) {
          <p class="fs-muted">Nessun parametro per questo tab.</p>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="close()">Chiudi</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .fs { display: flex; flex-direction: column; gap: 12px; padding-top: 4px; }
    .fs h3 { margin: 8px 0 0; font-size: 1rem; }
    .fs-row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
    .fs-field { width: 240px; }
    .fs-field--short { width: 180px; }
    .fs-fee { display: flex; flex-direction: column; gap: 4px; }
    .fs-label { font-weight: 500; }
    .fs-muted { color: var(--app-text-muted); font-size: 0.875rem; }
  `],
})
export class ForecastSettingsDialogComponent {
  private service = inject(ForecastService);
  private toast = inject(ToastService);
  private ref = inject(MatDialogRef<ForecastSettingsDialogComponent, TypeView>);

  view: TypeView = inject<{view: TypeView}>(MAT_DIALOG_DATA).view;
  readonly tabLabel = TAB_LABEL;
  readonly eur = eur;
  busy = false;
  hardType: ForecastHardType | null = null;
  unit = '';
  proposed = '';
  feeRows: CurrentRow[] = [];
  private changed = false;

  constructor() {
    this.refresh();
    // Chiusura con Esc o clic fuori: come «Chiudi», così la pagina riceve la vista.
    this.ref.backdropClick().subscribe(() => this.close());
    this.ref.keydownEvents().subscribe(e => {
      if (e.key === 'Escape') this.close();
    });
  }

  private refresh(): void {
    const v = this.view;
    this.hardType = v.hard_type === 'MIXED' ? null : v.hard_type;
    this.unit = unitLabel(v.hard_type);
    this.proposed = priceText(v.setting.proposed_price, v.hard_type);
    this.feeRows = v.current.rows.filter(r => r.fee);
  }

  private num(raw: string): number | null {
    return raw === '' ? null : Number(raw);
  }

  private warn(summary: string, detail: string): void {
    this.toast.add({severity: 'warn', summary, detail});
  }

  saveType(priceRaw: string, increaseRaw: string): void {
    if (!this.hardType) return;
    const price = this.num(priceRaw);
    const increase = this.num(increaseRaw);
    if (price !== null && (!Number.isFinite(price) || price <= 0 || price > 999999)) {
      return this.warn('Costo unitario non valido', 'Inserisci un numero maggiore di zero e fino a 999999.');
    }
    if (increase !== null && (!Number.isFinite(increase) || increase < -50 || increase > 200)) {
      return this.warn('Aumento non valido', 'Inserisci una percentuale tra −50 e 200.');
    }
    if (price === this.view.setting.unit_price && increase === this.view.setting.increase_pct) return;
    this.run(this.service.setSetting(this.hardType, {unit_price: price, increase_pct: increase}));
  }

  saveFee(r: CurrentRow, annualRaw: string, increaseRaw: string): void {
    const annual = this.num(annualRaw);
    const increase = this.num(increaseRaw);
    if (annual !== null && (!Number.isFinite(annual) || annual < 0)) {
      return this.warn('Canone non valido', 'Inserisci un importo non negativo.');
    }
    if (increase !== null && (!Number.isFinite(increase) || increase < -100 || increase > 1000)) {
      return this.warn('Aumento non valido', 'Inserisci una percentuale tra −100 e 1000.');
    }
    const before = r.fee;
    if (annual === (before?.manual ? before.annual : null) && increase === (before?.increase_pct ?? null)) return;
    this.run(this.service.setChapterSetting(r.chapter_id, {fee_annual: annual, fee_increase_pct: increase}));
  }

  private run(call: ReturnType<ForecastService['setSetting']>): void {
    this.busy = true;
    call.subscribe({
      next: v => {
        this.busy = false;
        this.changed = true;
        // La risposta è la vista del tab del capitolo: tenerla solo se è lo stesso tab.
        if (v.hard_type === this.view.hard_type) {
          this.view = v;
          this.refresh();
        }
      },
      error: err => {
        this.busy = false;
        const message = err?.error?.message;
        this.toast.add({severity: 'error', summary: 'Parametri non salvati',
          detail: Array.isArray(message) ? message.join(' ') : (message ?? '')});
      },
    });
  }

  close(): void {
    this.ref.close(this.changed ? this.view : undefined);
  }
}
