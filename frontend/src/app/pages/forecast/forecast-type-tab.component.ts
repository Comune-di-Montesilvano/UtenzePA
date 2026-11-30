import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, OnChanges, Output} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatTooltipModule} from '@angular/material/tooltip';
import {EntityNavigatorService} from '../../core/services/entity-navigator.service';
import {ToastService} from '../../core/services/toast.service';
import {
  chapterLabel, currentHeadline, currentMoveRows, eur, FORECAST_HINTS, MovePlan, nextHeadline, nextMoveRows,
  simulateMoves, SOURCE_LABEL, unitLabel,
} from './forecast.helpers';
import type {CurrentRow, ForecastHardType, TypeView, UtilityForecast} from './forecast.model';
import {ForecastService} from './forecast.service';

interface MoveLine {
  from: string;
  to: string;
  amount: number;
  note: string;
}

// Un tab della pagina Fabbisogno: esito dell'anno in corso e dell'anno dopo,
// impostazioni del tipo, tabelle per capitolo con il dettaglio delle utenze e
// gli spostamenti proposti (con i capitoli escludibili, solo nella pagina).
@Component({
  selector: 'app-forecast-type-tab',
  standalone: true,
  imports: [MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="fc">
      <div class="fc-cards">
        <div class="fc-card" [class.fc-card--short]="view.current.plan.status === 'short'">
          <div class="fc-title">{{ currentTitle }}</div>
          <div class="fc-small">
            impegnare {{ eur(view.current.plan.totals.commit) }} ·
            spostare {{ eur(view.current.plan.totals.move) }}
            @if (view.current.plan.totals.move_from_commitments > 0) {
              (di cui {{ eur(view.current.plan.totals.move_from_commitments) }} riducendo impegni)
            }
            · variazione {{ eur(view.current.plan.totals.variation) }}
          </div>
        </div>
        <div class="fc-card" [class.fc-card--short]="view.next.plan.extra > 0">
          <div class="fc-title">{{ nextTitle }}</div>
          <div class="fc-small">
            spostamenti tra capitoli {{ eur(nextMoved) }} · avanza {{ eur(view.next.plan.free) }}
          </div>
          @if (hardType) {
            <div class="fc-small">
              costo unitario {{ priceText }}
              @if (view.setting.trend !== null) { · andamento consumi {{ trendText }} }
              · aumento {{ view.setting.increase_pct ?? 0 }} %
            </div>
          }
        </div>
      </div>

      @if (hardType && canEdit) {
        <div class="fc-settings">
          <mat-form-field class="fc-field" subscriptSizing="dynamic">
            <mat-label>Costo unitario a mano ({{ unit }})</mat-label>
            <input #price matInput type="number" min="0" step="0.0001" [value]="view.setting.unit_price ?? ''"
                   [placeholder]="proposedText" (change)="save(price.value, increase.value)">
          </mat-form-field>
          @if (view.setting.unit_price !== null) {
            <button mat-stroked-button type="button" [disabled]="busy" (click)="save('', increase.value)">Torna al proposto</button>
          }
          <span class="fc-muted">Proposto: {{ proposedText }}</span>
          <mat-form-field class="fc-field fc-field--short" subscriptSizing="dynamic">
            <mat-label>Aumento anno dopo (%)</mat-label>
            <input #increase matInput type="number" step="0.5" [value]="view.setting.increase_pct ?? ''"
                   (change)="save(price.value, increase.value)">
          </mat-form-field>
        </div>
      }

      <h3>Anno {{ view.year }}</h3>
      <div class="fc-scroll">
        <table class="sheet-table">
          <thead>
            <tr>
              <th>Capitolo</th>
              <th class="num"><span class="tip" [matTooltip]="hints['utilities']">Utenze</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['billed']">Fatturato</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['expected']">Previsto</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['remaining']">Rimanenza</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['to_commit']">Da impegnare</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['balance']">Saldo</span></th>
              <th>Esito</th>
              <th class="num"><span class="tip" [matTooltip]="hints['coverage']">Copertura</span></th>
            </tr>
          </thead>
          <tbody>
            @for (r of view.current.rows; track r.chapter_id) {
              <tr class="row-clickable" tabindex="0" (click)="toggle(r.chapter_id)" (keydown.enter)="toggle(r.chapter_id)">
                <td>
                  <mat-icon class="fc-caret">{{ open.has(r.chapter_id) ? 'expand_less' : 'expand_more' }}</mat-icon>
                  {{ r.label }}
                  @if (r.destination) { <span class="fc-muted"> · {{ r.destination }}</span> }
                  @if (r.non_supply_remaining > 0) {
                    <span class="fc-chip" [matTooltip]="hints['non_supply_remaining']">impegni non di fornitura {{ eur(r.non_supply_remaining) }}</span>
                  }
                  @if (r.paid_elsewhere > 0) {
                    <span class="fc-chip" [matTooltip]="hints['paid_elsewhere']">pagato altrove {{ eur(r.paid_elsewhere) }}</span>
                  }
                  @if (r.shares_without_lines > 0) {
                    <span class="fc-chip" [matTooltip]="hints['shares_without_lines']">canoni {{ eur(r.shares_without_lines) }}</span>
                  }
                </td>
                <td class="num">{{ r.utilities }}</td>
                <td class="num">{{ eur(r.billed) }}</td>
                <td class="num">{{ eur(r.expected) }}</td>
                <td class="num">{{ eur(r.remaining) }}</td>
                <td class="num">{{ eur(r.to_commit) }}</td>
                <td class="num" [class.fc-danger]="r.balance < 0">{{ eur(r.balance) }}</td>
                <td>{{ outcome(r) }}</td>
                <td class="num" [class.fc-danger]="r.coverage < 0.6">{{ pct(r.coverage) }}</td>
              </tr>
              @if (open.has(r.chapter_id)) {
                <tr class="fc-detail"><td colspan="9">
                  @if (open.get(r.chapter_id); as list) {
                    <table class="sheet-table fc-inner">
                      <thead><tr><th>Utenza</th><th>Origine della stima</th><th class="num">Costo unitario</th>
                        <th class="num">Fatturato {{ view.year }}</th><th class="num">Previsto {{ view.year }}</th>
                        <th class="num">Anno {{ view.year + 1 }}</th></tr></thead>
                      <tbody>
                        @for (u of list; track u.id) {
                          <tr class="row-clickable" tabindex="0" (click)="openUtility(u.id)" (keydown.enter)="openUtility(u.id)">
                            <td>{{ u.utility_code || 'id ' + u.id }}</td>
                            <td>{{ sourceLabel[u.source] }}</td>
                            <td class="num">{{ u.unit_price === null ? '—' : u.unit_price.toLocaleString('it-IT', {maximumFractionDigits: 4}) }}</td>
                            <td class="num">{{ eur(yearOf(u, view.year)?.billed ?? 0) }}</td>
                            <td class="num">{{ eur(yearOf(u, view.year)?.expected ?? 0) }}</td>
                            <td class="num">{{ eur(nextOf(u)) }}</td>
                          </tr>
                        } @empty {
                          <tr><td colspan="6" class="fc-muted">Nessuna utenza.</td></tr>
                        }
                      </tbody>
                    </table>
                  } @else {
                    <span class="fc-muted">Caricamento…</span>
                  }
                </td></tr>
              }
            }
            <tr class="fc-muted">
              <td>Senza capitolo: {{ view.without_chapter.utilities }} utenze</td>
              <td></td><td class="num">{{ eur(view.without_chapter.billed) }}</td>
              <td class="num">{{ eur(view.without_chapter.expected) }}</td><td colspan="5"></td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Anno {{ view.year + 1 }}</h3>
      <div class="fc-scroll">
        <table class="sheet-table">
          <thead>
            <tr>
              <th>Capitolo</th>
              <th class="num"><span class="tip" [matTooltip]="hints['prev_year_spend']">Spesa {{ view.year - 1 }}</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['next_expected']">Previsto {{ view.year + 1 }}</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['budget']">Stanziato {{ view.year + 1 }}</span></th>
              <th class="num"><span class="tip" [matTooltip]="hints['difference']">Differenza</span></th>
            </tr>
          </thead>
          <tbody>
            @for (r of view.next.rows; track r.chapter_id) {
              <tr>
                <td>{{ r.label }}</td>
                <td class="num">{{ eur(r.prev_year_spend) }}</td>
                <td class="num">{{ eur(r.expected) }}</td>
                <td class="num">
                  {{ eur(r.budget) }}
                  @if (r.budget_source === 'adjusted') { <span class="fc-chip">assestato {{ view.year }}</span> }
                </td>
                <td class="num" [class.fc-danger]="(r.difference ?? 0) < 0">{{ eur(r.difference) }}</td>
              </tr>
            }
            <tr class="fc-muted">
              <td>Senza capitolo: {{ view.without_chapter.utilities }} utenze</td>
              <td></td><td class="num">{{ eur(view.without_chapter.next_expected) }}</td><td colspan="2"></td>
            </tr>
          </tbody>
        </table>
      </div>

      @if (hardType) {
        <div class="fc-sim-grid">
          @for (box of boxes; track box.year) {
            <div class="fc-sim">
              <h3>Spostamenti {{ box.year }}</h3>
              @if (box.donors.length) {
                <div class="fc-muted">Capitoli che possono cedere (togli la spunta per escluderli; non si salva):</div>
                @for (d of box.donors; track d) {
                  <mat-checkbox [checked]="!excluded(box.year).has(d)" (change)="setDonor(box.year, d, $event.checked)">
                    {{ label(d) }}
                  </mat-checkbox>
                }
              }
              @for (m of box.lines; track $index) {
                <div class="fc-sim-row"><span>{{ m.from }} → {{ m.to }}@if (m.note) {<span class="fc-muted"> · {{ m.note }}</span>}</span>
                  <strong>{{ eur(m.amount) }}</strong></div>
              } @empty {
                <div class="fc-muted">Nessuno spostamento.</div>
              }
              <div class="fc-sim-total">
                <span>{{ box.year === view.year ? 'Variazione' : 'Da chiedere in più' }}: <strong>{{ eur(box.extra) }}</strong></span>
                @if (box.simulated) { <span>simulazione con esclusioni</span> }
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .fc { display: flex; flex-direction: column; gap: 1rem; padding: 1rem 0; }
    .fc h3 { margin: 0.5rem 0 0; font-size: 1rem; }
    .fc-cards { display: flex; gap: 1rem; flex-wrap: wrap; }
    .fc-card { flex: 1 1 280px; border-radius: 6px; padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 6px;
      background: var(--tone-ok-bg); color: var(--tone-ok-fg); }
    .fc-card--short { background: var(--tone-danger-bg); color: var(--tone-danger-fg); }
    .fc-title { font-weight: 600; font-size: 1.1rem; }
    .fc-small { font-size: 0.875rem; }
    .fc-settings { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
    .fc-field { width: 220px; }
    .fc-field--short { width: 190px; }
    .fc-muted { color: var(--app-text-muted); font-size: 0.875rem; }
    .fc-scroll { overflow-x: auto; }
    .num { text-align: right; white-space: nowrap; }
    .sheet-table th.num { text-align: right; }
    .fc-caret { font-size: 18px; width: 18px; height: 18px; vertical-align: text-bottom; }
    .fc-danger { color: var(--tone-danger-fg); }
    .fc-chip { font-size: 0.75rem; padding: 1px 8px; border-radius: 10px; background: var(--tone-warn-bg); color: var(--tone-warn-fg);
      margin-left: 6px; white-space: nowrap; }
    .fc-detail > td { padding: 8px 0 8px 28px; background: var(--app-surface-2); }
    .fc-inner { font-size: 0.8125rem; }
    .fc-sim-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
    .fc-sim { display: flex; flex-direction: column; gap: 8px; border: 1px solid var(--app-border); border-radius: 6px; padding: 12px; }
    .fc-sim-row { display: flex; justify-content: space-between; gap: 12px; font-size: 0.875rem; }
    .fc-sim-total { display: flex; gap: 1.25rem; flex-wrap: wrap; padding: 8px 12px; border-radius: 6px; font-size: 0.875rem;
      background: var(--tone-info-bg); color: var(--tone-info-fg); }
  `],
})
export class ForecastTypeTabComponent implements OnChanges {
  private service = inject(ForecastService);
  private navigator = inject(EntityNavigatorService);
  private toast = inject(ToastService);

  @Input({required: true}) view!: TypeView;
  @Input() canEdit = false;
  // Impostazioni salvate: la pagina aggiorna i riquadri in testa.
  @Output() viewChange = new EventEmitter<TypeView>();
  // Una scheda modificata: la pagina fa ricalcolare.
  @Output() changed = new EventEmitter<void>();

  readonly eur = eur;
  readonly hints = FORECAST_HINTS;
  readonly sourceLabel = SOURCE_LABEL;
  busy = false;
  // Campi cache, ricostruiti a ogni vista nuova o spunta.
  hardType: ForecastHardType | null = null;
  unit = '';
  currentTitle = '';
  nextTitle = '';
  priceText = '';
  proposedText = '';
  trendText = '';
  nextMoved = 0;
  open = new Map<number, UtilityForecast[] | null>();
  boxes: {year: number; donors: number[]; lines: MoveLine[]; extra: number; simulated: boolean}[] = [];
  private exclusions = new Map<number, Set<number | null>>();

  ngOnChanges(): void {
    const v = this.view;
    this.hardType = v.hard_type === 'MIXED' ? null : v.hard_type;
    this.unit = unitLabel(v.hard_type);
    this.currentTitle = currentHeadline(v);
    this.nextTitle = nextHeadline(v);
    this.nextMoved = Math.round(v.next.plan.moves.reduce((s, m) => s + m.amount, 0) * 100) / 100;
    const s = v.setting;
    this.proposedText = s.proposed_price === null ? 'non calcolabile' : this.price(s.proposed_price);
    this.priceText = s.unit_price !== null ? `${this.price(s.unit_price)} (a mano)` : this.proposedText;
    this.trendText = s.trend === null ? '' : this.signedPct(s.trend - 1);
    for (const id of [...this.open.keys()]) {
      if (!v.current.rows.some(r => r.chapter_id === id)) this.open.delete(id);
    }
    this.buildBoxes();
  }

  private price(p: number): string {
    return `${p.toLocaleString('it-IT', {minimumFractionDigits: 4, maximumFractionDigits: 4})} ${this.unit}`;
  }

  private signedPct(x: number): string {
    const pct = Math.round(x * 100);
    return `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)} %`;
  }

  pct(x: number): string {
    return `${Math.round(x * 100)} %`;
  }

  label(id: number | null): string {
    return chapterLabel(this.view, id);
  }

  excluded(year: number): Set<number | null> {
    let set = this.exclusions.get(year);
    if (!set) {
      set = new Set();
      this.exclusions.set(year, set);
    }
    return set;
  }

  setDonor(year: number, chapterId: number, use: boolean): void {
    const set = this.excluded(year);
    if (use) set.delete(chapterId);
    else set.add(chapterId);
    this.buildBoxes();
  }

  // Senza esclusioni: la proposta del backend (con gli impegni da ridurre);
  // con esclusioni: simulazione locale.
  private buildBoxes(): void {
    const v = this.view;
    const commitment = (id: number): string => v.current.commitments.find(c => c.id === id)?.label ?? `id ${id}`;
    const current = currentMoveRows(v);
    const next = nextMoveRows(v);
    const donorsOf = (rows: {chapter_id: number | null; request: number | null}[]): number[] =>
      rows.filter(r => (r.request ?? 0) < 0 && r.chapter_id !== null).map(r => r.chapter_id as number);
    const fromPlan = (p: MovePlan): MoveLine[] =>
      p.moves.map(m => ({from: this.label(m.from), to: this.label(m.to), amount: m.amount, note: ''}));
    const nowExcluded = this.excluded(v.year);
    const nextExcluded = this.excluded(v.year + 1);
    const nowSim = nowExcluded.size ? simulateMoves(current, nowExcluded) : null;
    const nextSim = nextExcluded.size ? simulateMoves(next, nextExcluded) : null;
    this.boxes = [
      {
        year: v.year,
        donors: donorsOf(current),
        lines: nowSim ? fromPlan(nowSim) : v.current.plan.actions.flatMap(a => a.moves_in.map(m => ({
          from: this.label(m.from),
          to: this.label(a.chapter_id),
          amount: m.amount,
          note: m.reduce.map(x => `riduci impegno ${commitment(x.commitment_id)} di ${eur(x.amount)}`).join('; '),
        }))),
        extra: nowSim ? nowSim.extra : v.current.plan.totals.variation,
        simulated: !!nowSim,
      },
      {
        year: v.year + 1,
        donors: donorsOf(next),
        lines: nextSim ? fromPlan(nextSim) : v.next.plan.moves.map(m => ({
          from: this.label(m.from), to: this.label(m.to), amount: m.amount, note: '',
        })),
        extra: nextSim ? nextSim.extra : v.next.plan.extra,
        simulated: !!nextSim,
      },
    ];
  }

  outcome(r: CurrentRow): string {
    const a = this.view.current.plan.actions.find(x => x.chapter_id === r.chapter_id);
    if (!a) {
      if (r.alert === 'insufficient_data') return 'dati insufficienti';
      return r.balance >= 0 ? 'basta' : 'manca poco';
    }
    const parts: string[] = [];
    if (a.commit > 0) parts.push(`impegnare ${eur(a.commit)}`);
    const moved = a.moves_in.reduce((s, m) => s + m.amount, 0);
    if (moved > 0) parts.push(`ricevere ${eur(moved)}`);
    if (a.variation > 0) parts.push(`variazione ${eur(a.variation)}`);
    return parts.join(' · ');
  }

  yearOf(u: UtilityForecast, year: number) {
    return u.years.find(y => y.year === year);
  }

  nextOf(u: UtilityForecast): number {
    const y = this.yearOf(u, this.view.year + 1);
    return (y?.billed ?? 0) + (y?.expected ?? 0);
  }

  toggle(chapterId: number): void {
    if (this.open.has(chapterId)) {
      this.open.delete(chapterId);
      return;
    }
    this.open.set(chapterId, null);
    this.service.chapterUtilities(chapterId).subscribe({
      next: list => {
        if (!this.open.has(chapterId)) return;
        this.open.set(chapterId, [...list].sort((a, b) =>
          (b.years.find(y => y.year === this.view.year)?.expected ?? 0) - (a.years.find(y => y.year === this.view.year)?.expected ?? 0)));
      },
      error: () => this.open.delete(chapterId),
    });
  }

  openUtility(id: number): void {
    this.navigator.openUtility(id).subscribe(saved => {
      if (saved) this.changed.emit();
    });
  }

  save(priceRaw: string, increaseRaw: string): void {
    if (!this.hardType) return;
    const price = priceRaw === '' ? null : Number(priceRaw);
    const increase = increaseRaw === '' ? null : Number(increaseRaw);
    if (price !== null && (!Number.isFinite(price) || price <= 0 || price > 999999)) {
      this.toast.add({severity: 'warn', summary: 'Costo unitario non valido', detail: 'Inserisci un numero maggiore di zero e fino a 999999.'});
      return;
    }
    if (increase !== null && (!Number.isFinite(increase) || increase < -50 || increase > 200)) {
      this.toast.add({severity: 'warn', summary: 'Aumento non valido', detail: 'Inserisci una percentuale tra −50 e 200.'});
      return;
    }
    if (price === this.view.setting.unit_price && increase === this.view.setting.increase_pct) return;
    this.busy = true;
    this.service.setSetting(this.hardType, {unit_price: price, increase_pct: increase}).subscribe({
      next: v => {
        this.busy = false;
        this.viewChange.emit(v);
      },
      error: err => {
        this.busy = false;
        const message = err?.error?.message;
        this.toast.add({severity: 'error', summary: 'Impostazioni non salvate',
          detail: Array.isArray(message) ? message.join(' ') : (message ?? '')});
      },
    });
  }
}
