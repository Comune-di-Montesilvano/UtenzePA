import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, OnChanges, Output} from '@angular/core';
import {EntityNavigatorService} from '../../core/services/entity-navigator.service';
import {eur, FORECAST_HINTS, SOURCE_LABEL} from './forecast.helpers';
import type {ChapterFeeView, UtilityForecast} from './forecast.model';
import {ForecastService} from './forecast.service';
import {formatNumber} from '../../core/helpers/number-format';

// Dettaglio di un capitolo (clic sulla riga, in entrambe le schede): canone,
// bollini e utenze con l'origine della stima.
@Component({
  selector: 'app-forecast-chapter-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="cd">
      @if (fee) {
        <div class="cd-fee">
          <strong>Canone</strong>
          fatturato {{ eur(fee.billed) }} · ancora da fatturare {{ eur(fee.expected) }} ·
          annuo {{ eur(fee.annual) }} ({{ fee.manual ? 'a mano' : 'dalle fatture' }})
          @if (fee.ended) { · <span class="cd-warn">finito: nessuna fattura da oltre 4 mesi, le utenze sono stimate dai consumi</span> }
        </div>
      }
      @if (nonSupply > 0 || paidElsewhere > 0) {
        <div class="cd-chips">
          @if (nonSupply > 0) {
            <span class="cd-chip" [title]="hints['non_supply_remaining']">impegni non di fornitura {{ eur(nonSupply) }}</span>
          }
          @if (paidElsewhere > 0) {
            <span class="cd-chip" [title]="hints['paid_elsewhere']">pagato su altri capitoli {{ eur(paidElsewhere) }}</span>
          }
        </div>
      }
      @if (list === null) {
        <span class="cd-muted">Caricamento…</span>
      } @else {
        <table class="sheet-table cd-inner">
          <thead><tr><th>Utenza</th><th>Origine della stima</th><th class="num">Costo unitario</th>
            <th class="num">Anno {{ year }}</th><th class="num">Anno {{ year + 1 }}</th></tr></thead>
          <tbody>
            @for (u of list; track u.id) {
              <tr class="row-clickable" tabindex="0" (click)="openUtility(u.id)" (keydown.enter)="openUtility(u.id)">
                <td>{{ u.utility_code || 'id ' + u.id }}</td>
                <td>{{ sourceLabel[u.source] }}</td>
                <td class="num">{{ u.unit_price === null ? '—' : formatNumber(u.unit_price, 0, 4) }}</td>
                <td class="num">{{ eur(totalOf(u, year)) }}</td>
                <td class="num">{{ eur(totalOf(u, year + 1)) }}</td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="cd-muted">Nessuna utenza.</td></tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
  styles: [`
    .cd { display: flex; flex-direction: column; gap: 8px; }
    .cd-fee { font-size: 0.875rem; }
    .cd-chips { display: flex; gap: 6px; flex-wrap: wrap; }
    .cd-chip { font-size: 0.75rem; padding: 1px 8px; border-radius: 10px; background: var(--tone-warn-bg); color: var(--tone-warn-fg); }
    .cd-warn { color: var(--tone-warn-fg); }
    .cd-muted { color: var(--app-text-muted); font-size: 0.875rem; }
    .cd-inner { font-size: 0.8125rem; }
    .num { text-align: right; white-space: nowrap; }
    .sheet-table th.num { text-align: right; }
  `],
})
export class ForecastChapterDetailComponent implements OnChanges {
  readonly formatNumber = formatNumber;
  private service = inject(ForecastService);
  private navigator = inject(EntityNavigatorService);

  @Input({required: true}) chapterId!: number;
  @Input({required: true}) year!: number;
  @Input() fee: ChapterFeeView | null = null;
  @Input() nonSupply = 0;
  @Input() paidElsewhere = 0;
  // Una scheda utenza salvata: la pagina fa ricalcolare.
  @Output() changed = new EventEmitter<void>();

  readonly eur = eur;
  readonly hints = FORECAST_HINTS;
  readonly sourceLabel = SOURCE_LABEL;
  list: UtilityForecast[] | null = null;
  private loadedFor: number | null = null;

  ngOnChanges(): void {
    if (this.loadedFor === this.chapterId) return;
    this.loadedFor = this.chapterId;
    this.list = null;
    const id = this.chapterId;
    this.service.chapterUtilities(id).subscribe({
      next: list => {
        if (this.chapterId !== id) return;
        this.list = [...list].sort((a, b) => this.totalOf(b, this.year) - this.totalOf(a, this.year));
      },
      error: () => (this.list = []),
    });
  }

  totalOf(u: UtilityForecast, year: number): number {
    const y = u.years.find(x => x.year === year);
    return (y?.billed ?? 0) + (y?.expected ?? 0);
  }

  openUtility(id: number): void {
    this.navigator.openUtility(id).subscribe(saved => {
      if (saved) this.changed.emit();
    });
  }
}
