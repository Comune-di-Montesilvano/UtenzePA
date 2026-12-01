import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MAT_DIALOG_DATA, MatDialogModule, MatDialogRef} from '@angular/material/dialog';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatInputModule} from '@angular/material/input';
import {Observable} from 'rxjs';
import {ToastService} from '../../core/services/toast.service';
import {ContractGroup, contractGroups, eur, priceText, TAB_LABEL, unitLabel} from './forecast.helpers';
import type {AgreementParams, ContractParams, ForecastHardType, TypeView} from './forecast.model';
import {ForecastService} from './forecast.service';

// Parametri del fabbisogno (Admin/Operatore). Tipo: costo unitario a mano e
// aumento delle bollette di ripiego. Convenzioni: prezzo dell'energia oggi e
// l'anno prossimo (l'anno prossimo cambia della differenza sulle unità) e
// aumento. Contratti: aumento delle bollette; con canone, canone annuo a mano
// e aumento del canone, raggruppati sotto la loro convenzione. Per ogni utenza vale il primo indicato tra contratto,
// convenzione e tipo. Ogni campo si salva da solo; alla chiusura la pagina
// riceve l'ultima vista.
@Component({
  selector: 'app-forecast-settings-dialog',
  standalone: true,
  imports: [MatButtonModule, MatCheckboxModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <h2 mat-dialog-title>Parametri · {{ tabLabel[view.hard_type] }}</h2>
    <mat-dialog-content>
      <div class="fs">
        <p class="fs-muted">
          Anno prossimo: per ogni utenza vale il primo indicato tra contratto, convenzione e tipo.
          Il prezzo della convenzione, se indicato, vale al posto dell’aumento delle bollette.
        </p>
        @if (hardType) {
          <h3>Tipo · {{ tabLabel[view.hard_type] }}</h3>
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
          <mat-form-field subscriptSizing="dynamic" class="fs-field fs-field--wide">
            <mat-label>Aumento bollette anno prossimo (%)</mat-label>
            <input #increase matInput type="number" step="0.5" [value]="view.setting.increase_pct ?? ''"
                   (change)="saveType(price.value, increase.value)">
          </mat-form-field>
        }

        @if (groups.length) {
          <h3>Convenzioni e contratti</h3>
          @for (g of groups; track g.agreement?.id ?? 0) {
            <div class="fs-group">
              @if (g.agreement; as a) {
                <div class="fs-label">{{ a.name }}</div>
                <div class="fs-row">
                  <mat-form-field subscriptSizing="dynamic" class="fs-field fs-field--short">
                    <mat-label>Prezzo {{ view.year }} ({{ unit }})</mat-label>
                    <input #pc matInput type="number" min="0" step="0.0001" [value]="a.price_current ?? ''"
                           (change)="saveAgreement(a, pc.value, pn.value, ai.value)">
                  </mat-form-field>
                  <mat-form-field subscriptSizing="dynamic" class="fs-field fs-field--short">
                    <mat-label>Prezzo {{ view.year + 1 }} ({{ unit }})</mat-label>
                    <input #pn matInput type="number" min="0" step="0.0001" [value]="a.price_next ?? ''"
                           (change)="saveAgreement(a, pc.value, pn.value, ai.value)">
                  </mat-form-field>
                  <mat-form-field subscriptSizing="dynamic" class="fs-field fs-field--short">
                    <mat-label>Aumento bollette (%)</mat-label>
                    <input #ai matInput type="number" step="0.5" [value]="a.usage_increase_pct ?? ''"
                           (change)="saveAgreement(a, pc.value, pn.value, ai.value)">
                  </mat-form-field>
                </div>
              } @else {
                <div class="fs-label">Senza convenzione</div>
              }
              @if (g.contracts.length) {
                <details class="fs-contracts" [open]="g.open">
                  <summary>Contratti ({{ g.contracts.length }})</summary>
                  @for (k of g.contracts; track k.id) {
                    <div class="fs-block">
                      <div class="fs-sublabel">
                        {{ k.label }}
                        @if (k.fee) { <span class="fs-muted">· canone{{ k.fee.ended ? ' finito' : '' }}</span> }
                      </div>
                      <mat-checkbox [checked]="k.excluded"
                                    (change)="saveContract(k, str(k.usage_increase_pct), str(k.fee_annual), str(k.fee_increase_pct), $event.checked)">
                        Escluso dal fabbisogno (impegni gestiti a mano)
                      </mat-checkbox>
                      @if (!k.excluded) {
                      <div class="fs-row">
                        <mat-form-field subscriptSizing="dynamic" class="fs-field fs-field--short">
                          <mat-label>Aumento bollette (%)</mat-label>
                          <input #ci matInput type="number" step="0.5" [value]="k.usage_increase_pct ?? ''"
                                 (change)="saveContract(k, ci.value, str(k.fee_annual), str(k.fee_increase_pct))">
                        </mat-form-field>
                        @if (k.fee) {
                          <mat-form-field subscriptSizing="dynamic" class="fs-field">
                            <mat-label>Canone annuo a mano (€)</mat-label>
                            <input #fa matInput type="number" min="0" step="1" [value]="k.fee_annual ?? ''"
                                   [placeholder]="eur(k.fee.annual)" (change)="saveContract(k, ci.value, fa.value, fi.value)">
                          </mat-form-field>
                          <mat-form-field subscriptSizing="dynamic" class="fs-field fs-field--short">
                            <mat-label>Aumento canone (%)</mat-label>
                            <input #fi matInput type="number" step="0.5" [value]="k.fee_increase_pct ?? ''"
                                   (change)="saveContract(k, ci.value, fa.value, fi.value)">
                          </mat-form-field>
                          <span class="fs-muted">
                            @if (k.fee.manual) { a mano } @else { dalle fatture: {{ eur(k.fee.annual) }} }
                          </span>
                        }
                      </div>
                      }
                    </div>
                  }
                </details>
              } @else {
                <span class="fs-muted">Nessun contratto aperto di questo tipo.</span>
              }
            </div>
          }
        }
        @if (!hardType && !groups.length) {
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
    .fs-field--wide { width: 300px; }
    .fs-group { display: flex; flex-direction: column; gap: 6px; padding: 8px 12px; border: 1px solid var(--app-border); border-radius: 8px; }
    .fs-contracts summary { cursor: pointer; font-size: 0.875rem; }
    .fs-contracts[open] summary { margin-bottom: 8px; }
    .fs-block { display: flex; flex-direction: column; gap: 4px; margin: 0 0 8px 12px; }
    .fs-sublabel { font-size: 0.875rem; }
    .fs-label { font-weight: 500; }
    .fs-muted { color: var(--app-text-muted); font-size: 0.875rem; margin: 0; }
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
  groups: ContractGroup[] = [];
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
    this.groups = contractGroups(v);
  }

  // Valore salvato come testo del campo (vuoto = null).
  str(v: number | null): string {
    return v === null ? '' : String(v);
  }

  private num(raw: string): number | null {
    return raw === '' ? null : Number(raw);
  }

  private warn(summary: string, detail: string): void {
    this.toast.add({severity: 'warn', summary, detail});
  }

  private badIncrease(v: number | null, min: number, max: number): boolean {
    return v !== null && (!Number.isFinite(v) || v < min || v > max);
  }

  private badPrice(v: number | null): boolean {
    return v !== null && (!Number.isFinite(v) || v <= 0 || v > 999999);
  }

  saveType(priceRaw: string, increaseRaw: string): void {
    if (!this.hardType) return;
    const price = this.num(priceRaw);
    const increase = this.num(increaseRaw);
    if (this.badPrice(price)) {
      return this.warn('Costo unitario non valido', 'Inserisci un numero maggiore di zero e fino a 999999.');
    }
    if (this.badIncrease(increase, -50, 200)) {
      return this.warn('Aumento non valido', 'Inserisci una percentuale tra −50 e 200.');
    }
    if (price === this.view.setting.unit_price && increase === this.view.setting.increase_pct) return;
    this.run(this.service.setSetting(this.hardType, {unit_price: price, increase_pct: increase}));
  }

  saveAgreement(a: AgreementParams, currentRaw: string, nextRaw: string, increaseRaw: string): void {
    const value = {
      price_current: this.num(currentRaw),
      price_next: this.num(nextRaw),
      usage_increase_pct: this.num(increaseRaw),
    };
    if (this.badPrice(value.price_current) || this.badPrice(value.price_next)) {
      return this.warn('Prezzo non valido', 'Inserisci un numero maggiore di zero e fino a 999999.');
    }
    // Un prezzo solo: si aspetta l'altro, niente salvataggio né errore.
    if ((value.price_current === null) !== (value.price_next === null)) return;
    if (this.badIncrease(value.usage_increase_pct, -50, 200)) {
      return this.warn('Aumento non valido', 'Inserisci una percentuale tra −50 e 200.');
    }
    if (value.price_current === a.price_current && value.price_next === a.price_next
      && value.usage_increase_pct === a.usage_increase_pct) return;
    this.run(this.service.setAgreementSetting(a.id, this.view.hard_type, value));
  }

  saveContract(
    k: ContractParams, increaseRaw: string, annualRaw: string, feeIncreaseRaw: string, excluded = k.excluded,
  ): void {
    const value = {
      excluded,
      usage_increase_pct: this.num(increaseRaw),
      fee_annual: this.num(annualRaw),
      fee_increase_pct: this.num(feeIncreaseRaw),
    };
    if (this.badIncrease(value.usage_increase_pct, -50, 200)) {
      return this.warn('Aumento non valido', 'Inserisci una percentuale tra −50 e 200.');
    }
    if (value.fee_annual !== null && (!Number.isFinite(value.fee_annual) || value.fee_annual < 0)) {
      return this.warn('Canone non valido', 'Inserisci un importo non negativo.');
    }
    if (this.badIncrease(value.fee_increase_pct, -100, 1000)) {
      return this.warn('Aumento non valido', 'Inserisci una percentuale tra −100 e 1000.');
    }
    if (value.usage_increase_pct === k.usage_increase_pct && value.fee_annual === k.fee_annual
      && value.fee_increase_pct === k.fee_increase_pct && value.excluded === k.excluded) return;
    this.run(this.service.setContractSetting(k.id, this.view.hard_type, value));
  }

  private run(call: Observable<TypeView>): void {
    this.busy = true;
    call.subscribe({
      next: v => {
        this.busy = false;
        this.changed = true;
        this.view = v;
        this.refresh();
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
