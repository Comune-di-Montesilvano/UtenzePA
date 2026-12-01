import {ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output} from '@angular/core';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {ForecastChapterDetailComponent} from './forecast-chapter-detail.component';
import {
  chapterLabel, currentMoveRows, currentSentence, eur, FORECAST_HINTS, Move, OUTCOME_LABEL, simulateMoves, stepText,
} from './forecast.helpers';
import type {TypeView} from './forecast.model';

// Scheda «quest'anno»: bastano i soldi fino al 31/12? Frase, cosa fare,
// tabella per capitolo con il dettaglio.
@Component({
  selector: 'app-forecast-year-current',
  standalone: true,
  imports: [MatCheckboxModule, MatIconModule, MatTooltipModule, ForecastChapterDetailComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="fy">
      <div class="fy-card" [class.fy-card--short]="view.current.headline.status === 'short'">{{ sentence }}</div>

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
              <th class="num"><span class="tip" [matTooltip]="hints['billed']">Fatturato</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['to_bill']">Ancora da fatturare</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['total']">Totale anno</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['remaining']">Impegni rimasti</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['to_commit']">Da impegnare</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['difference']">Differenza</span></th>
              <th><span class="tip" [matTooltip]="hints['outcome']">Esito</span></th>
            </tr>
          </thead>
          <tbody>
            @for (r of view.current.rows; track r.chapter_id) {
              <tr class="row-clickable" tabindex="0" (click)="toggle(r.chapter_id)" (keydown.enter)="toggle(r.chapter_id)">
                <td>
                  <mat-icon class="fy-caret">{{ open.has(r.chapter_id) ? 'expand_less' : 'expand_more' }}</mat-icon>
                  {{ r.label }}
                  @if (r.fee && !r.fee.ended) { <span class="fy-muted">(canone)</span> }
                  @if (r.destination) { <span class="fy-muted"> · {{ r.destination }}</span> }
                  @if (r.coverage < 0.6) {
                    <mat-icon class="fy-warn" [matTooltip]="hints['coverage']" aria-label="Stima con pochi dati">warning</mat-icon>
                  }
                </td>
                <td class="num">{{ eur(r.billed) }}</td>
                <td class="num">{{ eur(r.to_bill) }}</td>
                <td class="num">{{ eur(r.total) }}</td>
                <td class="num">{{ eur(r.remaining) }}</td>
                <td class="num">{{ eur(r.to_commit) }}</td>
                <td class="num" [class.fy-danger]="r.difference < 0">{{ eur(r.difference) }}</td>
                <td>{{ outcomeLabel[r.outcome] }}</td>
              </tr>
              @if (open.has(r.chapter_id)) {
                <tr class="fy-detail"><td colspan="8">
                  <app-forecast-chapter-detail [chapterId]="r.chapter_id" [year]="view.year" [fee]="r.fee"
                                               [nonSupply]="r.non_supply_remaining" [paidElsewhere]="r.paid_elsewhere"
                                               (changed)="changed.emit()"></app-forecast-chapter-detail>
                </td></tr>
              }
            }
            @if (view.current.without_chapter.utilities) {
              <tr class="fy-muted">
                <td>Utenze senza capitolo ({{ view.current.without_chapter.utilities }})</td>
                <td class="num">{{ eur(view.current.without_chapter.billed) }}</td>
                <td class="num">{{ eur(view.current.without_chapter.to_bill) }}</td>
                <td class="num">{{ eur(view.current.without_chapter.billed + view.current.without_chapter.to_bill) }}</td>
                <td colspan="4"></td>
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
            <div class="fy-sim-total">Variazione: <strong>{{ eur(simulatedExtra) }}</strong></div>
          }
        </details>
      }
    </div>
  `,
  styleUrl: './forecast-year.scss',
})
export class ForecastYearCurrentComponent implements OnChanges {
  @Input({required: true}) view!: TypeView;
  @Output() changed = new EventEmitter<void>();

  readonly eur = eur;
  readonly hints = FORECAST_HINTS;
  readonly outcomeLabel = OUTCOME_LABEL;
  // Campi cache, ricostruiti a ogni vista nuova o spunta.
  sentence = '';
  steps: string[] = [];
  donors: number[] = [];
  simulated: Move[] = [];
  simulatedExtra = 0;
  open = new Set<number>();
  excluded = new Set<number | null>();

  ngOnChanges(): void {
    const v = this.view;
    this.sentence = currentSentence(v);
    this.steps = v.current.steps.map(s => stepText(v, s));
    this.donors = currentMoveRows(v).filter(r => (r.request ?? 0) < 0 && r.chapter_id !== null)
      .map(r => r.chapter_id as number);
    for (const id of [...this.open]) if (!v.current.rows.some(r => r.chapter_id === id)) this.open.delete(id);
    this.simulate();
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
    const plan = simulateMoves(currentMoveRows(this.view), this.excluded);
    this.simulated = plan.moves;
    this.simulatedExtra = plan.extra;
  }
}
