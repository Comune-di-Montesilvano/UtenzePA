import {ChangeDetectionStrategy, Component, EventEmitter, Input, Output} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {Observable} from 'rxjs';

export interface AlertItem {
  id: number;
  label: string;
  sub?: string | null;
}

// Riga «da fare» della dashboard: il clic apre l'elenco degli elementi qui sotto,
// il clic su un elemento ne apre la scheda (senza cambiare vista); per andare
// all'elenco filtrato c'è il pulsante dedicato a destra.
@Component({
  selector: 'app-dashboard-alert-row',
  standalone: true,
  imports: [MatIconModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="ar">
      <button type="button" class="dz-row ar-main" (click)="toggle()" [disabled]="count === 0" [attr.aria-expanded]="open">
        <span class="dz-count" [class.warn]="warn" [class.zero]="count === 0">{{ count }}</span>
        <span class="ar-label">{{ label }}</span>
      </button>
      <!-- Stesso ordine delle anomalie: elenco filtrato, poi freccia in fondo. -->
      @if (count > 0) {
        <button type="button" class="ar-view" (click)="view.emit()" [matTooltip]="viewLabel" [attr.aria-label]="viewLabel">
          <mat-icon>open_in_new</mat-icon>
        </button>
        <button type="button" class="ar-toggle" (click)="toggle()" [attr.aria-expanded]="open"
                [attr.aria-label]="open ? 'Chiudi elenco' : 'Mostra elenco'">
          <mat-icon>{{ open ? 'expand_less' : 'expand_more' }}</mat-icon>
        </button>
      }
    </div>
    @if (open) {
      <ul class="ar-list">
        @if (items === null) {
          <li class="ar-muted">Caricamento…</li>
        } @else {
          @for (it of items; track it.id) {
            <li><button type="button" (click)="item.emit(it.id)">
              <span>{{ it.label }}</span>
              @if (it.sub) { <span class="ar-muted">{{ it.sub }}</span> }
            </button></li>
          } @empty {
            <li class="ar-muted">Nessun elemento.</li>
          }
        }
      </ul>
    }
  `,
  styles: [`
    .ar { display: flex; align-items: stretch; border-bottom: 1px solid var(--app-surface-2); }
    .ar .ar-main { border-bottom: 0; flex: 1; min-width: 0; }
    .ar-label { flex: 1; }
    .ar-toggle { flex: none; width: 40px; padding: 0 16px 0 0; border: 0; background: none; color: var(--app-muted); cursor: pointer; }
    .ar-toggle:hover { background: var(--app-surface-2); }
    .ar-view { flex: none; width: 28px; padding: 0; border: 0; background: none; color: var(--app-muted); cursor: pointer; }
    .ar-view:hover { color: var(--app-link); background: var(--app-surface-2); }
    .ar-view mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .ar-toggle mat-icon { font-size: 24px; width: 24px; height: 24px; }
    .ar-list { list-style: none; margin: 0; padding: 4px 0; max-height: 260px; overflow-y: auto;
      border-bottom: 1px solid var(--app-surface-2); background: var(--app-surface-2); font-size: 0.85rem; }
    .ar-list li { padding: 0; }
    .ar-list li.ar-muted { padding: 4px 14px 4px 64px; }
    .ar-list button { display: flex; gap: 8px; align-items: baseline; width: 100%; padding: 4px 14px 4px 64px; border: 0;
      background: none; color: var(--app-link); font: inherit; text-align: left; cursor: pointer; }
    .ar-list button:hover { text-decoration: underline; }
    .ar-muted { color: var(--app-muted); font-size: 0.8rem; }
  `],
})
export class DashboardAlertRowComponent {
  @Input() count = 0;
  @Input() label = '';
  @Input() warn = false;
  @Input() viewLabel = 'Apri l’elenco';
  /** Carica gli elementi alla prima apertura. */
  @Input() loader: (() => Observable<AlertItem[]>) | null = null;
  @Output() item = new EventEmitter<number>();
  @Output() view = new EventEmitter<void>();

  open = false;
  items: AlertItem[] | null = null;

  toggle(): void {
    this.open = !this.open;
    if (this.open && this.items === null && this.loader) {
      this.loader().subscribe({next: list => (this.items = list), error: () => (this.items = [])});
    }
  }

  /** Dopo un salvataggio nella scheda: ricarica alla prossima apertura (o subito se aperta). */
  reset(): void {
    this.items = null;
    if (this.open && this.loader) this.loader().subscribe({next: list => (this.items = list), error: () => (this.items = [])});
  }
}
