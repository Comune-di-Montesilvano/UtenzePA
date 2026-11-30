import {ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output} from '@angular/core';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {ForecastChapterDetailComponent} from './forecast-chapter-detail.component';
import {
  chapterLabel, eur, FORECAST_HINTS, Move, nextMoveRows, nextSentence, simulateMoves, stepText,
} from './forecast.helpers';
import type {CurrentRow, TypeView} from './forecast.model';

// Scheda «anno prossimo»: quanto serve contro lo stanziato, spostamenti e
// richiesta in più. Aumento del canone modificabile in riga.
@Component({
  selector: 'app-forecast-year-next',
  standalone: true,
  imports: [MatCheckboxModule, MatIconModule, MatTooltipModule, ForecastChapterDetailComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="fy">
      <div class="fy-card" [class.fy-card--short]="view.next.headline.status === 'short'">{{ sentence }}</div>

      @if (steps.length) {
        <div>
          <h3>Cosa fare</h3>
          <ol class="fy-steps">
            @for (s of steps; track $index) { <li>{{ s }}</li> }
          </ol>
        </div>
      }

      <div class="fy-scroll">
        <table class="sheet-table">
          <thead>
            <tr>
              <th>Capitolo</th>
              <th class="num"><span class="tip" [matTooltip]="hints['current_total']">Spesa {{ view.year }}</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['usage_increase']">Aumento bollette</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['fee_increase']">Aumento canone</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['need']">Serve {{ view.year + 1 }}</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['budget']">Stanziato {{ view.year + 1 }}</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['next_difference']">Differenza</span></th>
            </tr>
          </thead>
          <tbody>
            @for (r of view.next.rows; track r.chapter_id) {
              <tr class="row-clickable" tabindex="0" (click)="toggle(r.chapter_id)" (keydown.enter)="toggle(r.chapter_id)">
                <td>
                  <mat-icon class="fy-caret">{{ open.has(r.chapter_id) ? 'expand_less' : 'expand_more' }}</mat-icon>
                  {{ r.label }}
                  @if (r.has_fee) { <span class="fy-muted">(canone)</span> }
                  @if (r.destination) { <span class="fy-muted"> · {{ r.destination }}</span> }
                </td>
                <td class="num">{{ eur(r.current_total) }}</td>
                <td class="num">{{ pct(r.usage_increase_pct) }}</td>
                <td class="num">
                  @if (r.has_fee && canEdit) {
                    <input #fi class="fy-pct" type="number" step="0.5" [value]="r.fee_increase_pct ?? 0"
                           [attr.aria-label]="'Aumento canone ' + r.label" (click)="$event.stopPropagation()"
                           (keydown.enter)="$event.stopPropagation()"
                           (change)="feeIncrease.emit({chapter_id: r.chapter_id, pct: fi.value === '' ? null : +fi.value})"> %
                  } @else {
                    {{ pct(r.fee_increase_pct) }}
                  }
                </td>
                <td class="num">{{ eur(r.need) }}</td>
                <td class="num">
                  {{ eur(r.budget) }}
                  @if (r.budget_source === 'adjusted') { <span class="fy-muted">(assestato {{ view.year }})</span> }
                </td>
                <td class="num" [class.fy-danger]="(r.difference ?? 0) < 0">{{ eur(r.difference) }}</td>
              </tr>
              @if (open.has(r.chapter_id)) {
                <tr class="fy-detail"><td colspan="7">
                  <app-forecast-chapter-detail [chapterId]="r.chapter_id" [year]="view.year" [fee]="currentOf(r.chapter_id)?.fee ?? null"
                                               [nonSupply]="currentOf(r.chapter_id)?.non_supply_remaining ?? 0"
                                               [paidElsewhere]="currentOf(r.chapter_id)?.paid_elsewhere ?? 0"
                                               (changed)="changed.emit()"></app-forecast-chapter-detail>
                </td></tr>
              }
            }
            @if (view.next.without_chapter.utilities) {
              <tr class="fy-muted">
                <td>Utenze senza capitolo ({{ view.next.without_chapter.utilities }})</td>
                <td colspan="3"></td>
                <td class="num">{{ eur(view.next.without_chapter.need) }}</td>
                <td class="num">—</td>
                <td class="num fy-danger">{{ eur(-view.next.without_chapter.need) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>

      @if (donors.length && view.hard_type !== 'MIXED') {
        <details class="fy-sim">
          <summary>Provare gli spostamenti senza alcuni capitoli</summary>
          <div class="fy-muted">Togli la spunta ai capitoli da cui non vuoi spostare (prova, non si salva):</div>
          @for (d of donors; track d) {
            <mat-checkbox [checked]="!excluded.has(d)" (change)="setDonor(d, $event.checked)">{{ label(d) }}</mat-checkbox>
          }
          @if (excluded.size) {
            @for (m of simulated; track $index) {
              <div class="fy-sim-row"><span>{{ label(m.from) }} → {{ label(m.to) }}</span><strong>{{ eur(m.amount) }}</strong></div>
            } @empty {
              <div class="fy-muted">Nessuno spostamento.</div>
            }
            <div class="fy-sim-total">Da chiedere in più: <strong>{{ eur(simulatedExtra) }}</strong></div>
          }
        </details>
      }
    </div>
  `,
  styleUrl: './forecast-year.scss',
})
export class ForecastYearNextComponent implements OnChanges {
  @Input({required: true}) view!: TypeView;
  @Input() canEdit = false;
  @Output() changed = new EventEmitter<void>();
  @Output() feeIncrease = new EventEmitter<{chapter_id: number; pct: number | null}>();

  readonly eur = eur;
  readonly hints = FORECAST_HINTS;
  sentence = '';
  steps: string[] = [];
  donors: number[] = [];
  simulated: Move[] = [];
  simulatedExtra = 0;
  open = new Set<number>();
  excluded = new Set<number | null>();
  private currentById = new Map<number, CurrentRow>();

  ngOnChanges(): void {
    const v = this.view;
    this.sentence = nextSentence(v);
    this.steps = v.next.steps.map(s => stepText(v, s));
    this.donors = nextMoveRows(v).filter(r => (r.request ?? 0) < 0 && r.chapter_id !== null)
      .map(r => r.chapter_id as number);
    this.currentById = new Map(v.current.rows.map(r => [r.chapter_id, r]));
    for (const id of [...this.open]) if (!v.next.rows.some(r => r.chapter_id === id)) this.open.delete(id);
    this.simulate();
  }

  currentOf(id: number): CurrentRow | undefined {
    return this.currentById.get(id);
  }

  pct(p: number | null): string {
    return p === null ? '—' : `${p > 0 ? '+' : ''}${p.toLocaleString('it-IT')} %`;
  }

  label(id: number | null): string {
    return chapterLabel(this.view, id);
  }

  toggle(id: number): void {
    if (this.open.has(id)) this.open.delete(id);
    else this.open.add(id);
  }

  setDonor(id: number, use: boolean): void {
    if (use) this.excluded.delete(id);
    else this.excluded.add(id);
    this.simulate();
  }

  private simulate(): void {
    const plan = simulateMoves(nextMoveRows(this.view), this.excluded);
    this.simulated = plan.moves;
    this.simulatedExtra = plan.extra;
  }
}
