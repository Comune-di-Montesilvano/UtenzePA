import {ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, Input, OnInit} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatButtonToggleModule} from '@angular/material/button-toggle';
import {MatDatepickerModule} from '@angular/material/datepicker';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {MatSelectModule} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {Subject, switchMap} from 'rxjs';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import {toIsoDate} from '../../core/helpers/date.helper';
import {costStatus} from '../../core/helpers/entity-status';
import {formatEuro, formatNumber} from '../../core/helpers/number-format';
import {EntityNavigatorService} from '../../core/services/entity-navigator.service';
import {ConsumptionChartComponent} from '../utilities/consumptions/consumption-chart.component';
import {formatQty, MonthlyPoint} from '../utilities/consumptions/consumption.model';
import {coverageWarning, CostsPeriod, last12Months, spendPoints, typeLabel, yearPeriod} from './perimeter-costs.helpers';
import {CostsHardType, PerimeterCosts, PerimeterTypeCosts, PerimeterUtilityCosts} from './spending.model';
import {SpendingService} from './spending.service';

// Colori «dato» delle barre: la luce in giallo pieno (--type-light è un ambra
// scuro pensato per testo e chip, come riempimento sembra marrone).
const TYPE_COLOR: Record<CostsHardType, string> = {
  LIGHT: 'light-dark(#eab308, #facc15)', GAS: 'var(--type-gas)', WATER: 'var(--type-water)',
  INTERNET: 'var(--type-internet)', OTHER: 'var(--chart-series)',
};
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const BAR_STEP = 20;
const CHART_HEIGHT = 160;
const BASELINE = 175;
const SPEND_WIDTH = 860;

interface SpendBar {
  x: number;
  label: string | null;
  title: string;
  segments: {y: number; h: number; color: string}[];
}

const isoToDate = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const dateIt = (iso: string): string => iso.split('-').reverse().join('/');

// Tab «Costi e consumi» delle schede immobile e impianto: quanto costa il
// perimetro nel periodo, quanto consuma per tipo, mese per mese. Tutto
// calcolato dal backend (GET assets|plants/:id/costs); qui solo la vista.
@Component({
  selector: 'app-perimeter-costs-tab',
  standalone: true,
  imports: [
    FormsModule, MatButtonModule, MatButtonToggleModule, MatDatepickerModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressBarModule, MatSelectModule, MatTooltipModule, ConsumptionChartComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="pc">
      <div class="pc-bar">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="pc-date">
          <mat-label>Dal</mat-label>
          <input matInput [matDatepicker]="fromPicker" [ngModel]="fromDate" (dateChange)="setDate('from', $event.value)" placeholder="GG/MM/AAAA">
          <mat-datepicker-toggle matIconSuffix [for]="fromPicker"></mat-datepicker-toggle>
          <mat-datepicker #fromPicker></mat-datepicker>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="pc-date">
          <mat-label>Al</mat-label>
          <input matInput [matDatepicker]="toPicker" [ngModel]="toDate" (dateChange)="setDate('to', $event.value)" placeholder="GG/MM/AAAA">
          <mat-datepicker-toggle matIconSuffix [for]="toPicker"></mat-datepicker-toggle>
          <mat-datepicker #toPicker></mat-datepicker>
        </mat-form-field>
        <button mat-stroked-button type="button" [class.pc-on]="isPeriod(last12)" (click)="setPeriod(last12)">Ultimi 12 mesi</button>
        @for (y of years; track y) {
          <button mat-stroked-button type="button" [class.pc-on]="isPeriod(year(y))" (click)="setPeriod(year(y))">{{ y }}</button>
        }
      </div>
      @if (error) {
        <p class="pc-error">{{ error }}</p>
      }
      @if (loading) {
        <mat-progress-bar mode="indeterminate"></mat-progress-bar>
      }

      @if (data) {
        @if (!data.types.length) {
          <p class="pc-muted">Nessuna spesa né consumo dal {{ dateIt(data.from) }} al {{ dateIt(data.to) }}.</p>
        } @else {
          <div class="pc-cards">
            <div class="pc-card pc-total">
              <div class="pc-title">Totale dal {{ dateIt(data.from) }} al {{ dateIt(data.to) }}</div>
              <div class="pc-big">{{ eur(data.total.spend) }}</div>
              <div class="pc-muted pc-small">{{ data.total.utilities }} {{ data.total.utilities === 1 ? 'utenza' : 'utenze' }} con spesa o consumo · IVA inclusa</div>
            </div>
            @for (t of data.types; track t.hard_type) {
              <button type="button" class="pc-card pc-type" [class.pc-selected]="selected?.hard_type === t.hard_type"
                      [style.border-left-color]="color(t.hard_type)" (click)="selectType(t)"
                      [attr.aria-pressed]="selected?.hard_type === t.hard_type">
                <div class="pc-title">{{ label(t.hard_type) }}</div>
                <div class="pc-big">{{ eur(t.spend) }}</div>
                @if (t.unit) {
                  <div class="pc-small">{{ qty(t.consumption, t.unit) }}
                    @if (t.unit_cost !== null) { · {{ unitCost(t.unit_cost, t.unit) }} }
                  </div>
                }
                <div class="pc-muted pc-small">
                  {{ t.meters }} {{ t.meters === 1 ? 'contatore' : 'contatori' }}
                  @if (t.coverage !== null) {
                    · <span [class.pc-warn]="warn(t.coverage)"
                            [matTooltip]="warn(t.coverage) ? 'Pochi giorni con letture o consumi: il consumo del periodo è parziale' : 'Giorni con letture o consumi sui giorni a carico del Comune'">
                      dati {{ pct(t.coverage) }}</span>
                  }
                </div>
              </button>
            }
          </div>

          <div class="pc-section">
            <div class="pc-title">Spesa per mese</div>
            <svg [attr.viewBox]="'0 0 ' + spendWidth + ' 200'" style="width: 100%; height: 200px;" role="img" aria-label="Spesa mensile per tipo">
              <line x1="0" [attr.x2]="spendWidth" y1="175" y2="175" style="stroke: var(--app-border)" />
              @for (bar of spendBars; track $index) {
                <g>
                  <title>{{ bar.title }}</title>
                  @for (s of bar.segments; track $index) {
                    <rect [attr.x]="bar.x" [attr.y]="s.y" [attr.width]="spendBarWidth" [attr.height]="s.h" [style.fill]="s.color" />
                  }
                  <rect [attr.x]="bar.x - 3" y="0" [attr.width]="spendBarWidth + 6" height="176" fill="transparent" />
                  @if (bar.label) {
                    <text [attr.x]="bar.x + spendBarWidth / 2" y="192" text-anchor="middle" font-size="10" style="fill: var(--app-muted)">{{ bar.label }}</text>
                  }
                </g>
              }
            </svg>
            <div class="pc-legend">
              @for (t of data.types; track t.hard_type) {
                <span><span class="pc-swatch" [style.background]="color(t.hard_type)"></span> {{ label(t.hard_type) }}</span>
              }
            </div>
          </div>

          @if (selected; as t) {
            <div class="pc-section">
              <div class="pc-detail-bar">
                <div class="pc-title">{{ label(t.hard_type) }}</div>
                <mat-form-field appearance="outline" subscriptSizing="dynamic" class="pc-meter">
                  <mat-label>Contatore</mat-label>
                  <mat-select [value]="meterId" (selectionChange)="meterId = $event.value">
                    <mat-option [value]="ALL">Tutti ({{ t.meters }})</mat-option>
                    @for (u of t.utilities; track u.id) {
                      <mat-option [value]="u.id">{{ u.utility_code }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
                @if (t.unit) {
                  <mat-button-toggle-group [value]="mode" (change)="mode = $event.value" aria-label="Grafico in quantità o in euro">
                    <mat-button-toggle value="qty">{{ t.unit }}</mat-button-toggle>
                    <mat-button-toggle value="eur">€</mat-button-toggle>
                  </mat-button-toggle-group>
                }
              </div>
              <app-consumption-chart [points]="chartPoints()" [unit]="chartUnit()" [highlight]="period"></app-consumption-chart>

              <table class="app-simple-table pc-table">
                <thead>
                  <tr>
                    <th>Codice</th><th>Tipo</th>
                    @if (kind === 'asset') {
                      <th>Collegata</th>
                    }
                    <th>A carico di</th>
                    <th class="num">Spesa</th>
                    @if (t.unit) {
                      <th class="num">Consumo</th><th class="num">Costo unitario</th><th class="num">Dati</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (u of t.utilities; track u.id) {
                    <tr class="row-clickable" (click)="openUtility(u.id)">
                      <td>
                        {{ u.utility_code }}
                        @if (u.shared) {
                          <mat-icon class="pc-icon" matTooltip="Collegata anche ad altri immobili o impianti: spesa e consumo contati interi anche qui">share</mat-icon>
                        }
                      </td>
                      <td>{{ u.type_name }}</td>
                      @if (kind === 'asset') {
                        <td>{{ linkedVia(u) }}</td>
                      }
                      <td><app-status-badge size="sm" [info]="status(u)"></app-status-badge></td>
                      <td class="num">{{ eur(u.spend) }}</td>
                      @if (t.unit) {
                        <td class="num">{{ qty(u.consumption, t.unit) }}</td>
                        <td class="num">{{ u.unit_cost !== null ? unitCost(u.unit_cost, t.unit) : '—' }}</td>
                        <td class="num" [class.pc-warn]="warn(u.coverage)">{{ u.coverage !== null ? pct(u.coverage) : '—' }}</td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        }
      }
    </div>
  `,
  styles: [`
    .pc { display: flex; flex-direction: column; gap: 16px; padding: 8px 0; }
    .pc-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pc-date { width: 170px; }
    .pc-on { background: var(--app-surface-2); }
    .pc-cards { display: flex; gap: 12px; flex-wrap: wrap; }
    .pc-card { flex: 1 1 200px; border: 1px solid var(--app-border); border-radius: 6px; padding: 0.75rem 1rem;
      background: transparent; color: inherit; font: inherit; text-align: left; }
    .pc-type { border-left-width: 4px; cursor: pointer; }
    .pc-type:hover { background: var(--app-surface-2); }
    .pc-selected { box-shadow: 0 0 0 2px var(--chart-series); }
    .pc-title { font-weight: 600; margin-bottom: 4px; }
    .pc-big { font-size: 1.4rem; font-weight: 600; }
    .pc-small { font-size: 0.875rem; }
    .pc-muted { color: var(--app-muted); }
    .pc-warn { color: var(--tone-warn-fg); font-weight: 600; }
    .pc-error { color: var(--tone-danger-fg); }
    .pc-section { display: flex; flex-direction: column; gap: 8px; }
    .pc-detail-bar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .pc-meter { width: 240px; }
    .pc-legend { display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; font-size: 0.8rem; color: var(--app-muted); }
    .pc-swatch { display: inline-block; width: 10px; height: 10px; }
    .pc-icon { font-size: 16px; width: 16px; height: 16px; vertical-align: middle; color: var(--app-muted); }
    .pc-table { width: 100%; }
  `],
})
export class PerimeterCostsTabComponent implements OnInit {
  private spending = inject(SpendingService);
  private navigator = inject(EntityNavigatorService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private load$ = new Subject<CostsPeriod>();

  @Input({required: true}) kind!: 'asset' | 'plant';
  @Input({required: true}) id!: number;

  readonly last12 = last12Months(new Date());
  readonly dateIt = dateIt;
  readonly label = typeLabel;
  readonly warn = coverageWarning;
  readonly year = yearPeriod;

  period: CostsPeriod = this.last12;
  fromDate = isoToDate(this.period.from);
  toDate = isoToDate(this.period.to);
  years: number[] = [];
  data: PerimeterCosts | null = null;
  selected: PerimeterTypeCosts | null = null;
  // 0 = tutti i contatori (null non si vede nel mat-select).
  readonly ALL = 0;
  meterId = 0;
  mode: 'qty' | 'eur' = 'qty';
  loading = false;
  error: string | null = null;
  spendBars: SpendBar[] = [];
  spendWidth = 0;
  spendBarWidth = 14;

  ngOnInit(): void {
    this.load$.pipe(
      switchMap(p => {
        this.loading = true;
        this.error = null;
        return this.spending.costs(this.kind, this.id, p.from, p.to);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: data => {
        this.loading = false;
        this.data = data;
        if (data.years.length) this.years = data.years;
        const keep = data.types.find(t => t.hard_type === this.selected?.hard_type);
        this.selected = keep ?? data.types[0] ?? null;
        if (!this.selected?.utilities.some(u => u.id === this.meterId)) this.meterId = this.ALL;
        if (!this.selected?.unit) this.mode = 'eur';
        this.buildSpendBars(data);
        this.cdr.markForCheck();
      },
      error: err => {
        this.loading = false;
        this.error = err?.error?.message ?? 'Impossibile calcolare costi e consumi.';
        this.cdr.markForCheck();
      },
    });
    this.load$.next(this.period);
  }

  isPeriod(p: CostsPeriod): boolean {
    return p.from === this.period.from && p.to === this.period.to;
  }

  setPeriod(p: CostsPeriod): void {
    this.period = p;
    this.fromDate = isoToDate(p.from);
    this.toDate = isoToDate(p.to);
    this.load$.next(p);
  }

  setDate(which: 'from' | 'to', value: Date | null): void {
    if (!value) return;
    const next = {...this.period, [which]: toIsoDate(value)};
    if (next.from > next.to) {
      this.error = '«Dal» deve essere prima di «Al».';
      return;
    }
    this.setPeriod(next);
  }

  selectType(t: PerimeterTypeCosts): void {
    this.selected = t;
    this.meterId = this.ALL;
    if (!t.unit) this.mode = 'eur';
  }

  chartPoints(): MonthlyPoint[] {
    const t = this.selected;
    if (!t) return [];
    const monthly = this.meterId === this.ALL ? t.monthly : t.utilities.find(u => u.id === this.meterId)?.monthly ?? [];
    return this.mode === 'eur' || !t.unit ? spendPoints(monthly) : monthly;
  }

  chartUnit(): string | null {
    return this.mode === 'eur' || !this.selected?.unit ? '€' : this.selected.unit;
  }

  openUtility(id: number): void {
    this.navigator.openUtility(id).subscribe(() => this.load$.next(this.period));
  }

  linkedVia(u: PerimeterUtilityCosts): string {
    return [...(u.direct ? ['Diretta'] : []), ...u.plants].join(', ') || '—';
  }

  status(u: PerimeterUtilityCosts) {
    return costStatus({status: u.cost_status ?? 'COMUNE'});
  }

  color(t: CostsHardType): string {
    return TYPE_COLOR[t];
  }

  eur(v: number): string {
    return formatEuro(v);
  }

  qty(v: number | null, unit: string | null): string {
    return formatQty(v, unit);
  }

  unitCost(v: number, unit: string): string {
    return `${formatNumber(v, 2, 4)} €/${unit}`;
  }

  pct(v: number): string {
    return `${formatNumber(v * 100, 0)}%`;
  }

  // Barre impilate della spesa per tipo, solo sui mesi del periodo scelto.
  private buildSpendBars(data: PerimeterCosts): void {
    const from = data.from.slice(0, 7);
    const to = data.to.slice(0, 7);
    const months = data.monthly_spend.filter(m => m.month >= from && m.month <= to);
    const totals = months.map(m => Object.values(m.by_type).reduce((a, b) => a + (b ?? 0), 0));
    const max = Math.max(0, ...totals);
    const scale = (v: number) => (max > 0 ? (v / max) * CHART_HEIGHT : 0);
    // Pochi mesi: barre più larghe, il grafico occupa la larghezza disponibile.
    const step = Math.max(BAR_STEP, Math.floor(SPEND_WIDTH / Math.max(months.length, 1)));
    this.spendBarWidth = Math.round(step * 0.7);
    this.spendWidth = Math.max(months.length * step, step);
    let lastLabel = -Infinity;
    this.spendBars = months.map((m, i) => {
      const [y, mm] = m.month.split('-').map(Number);
      let top = BASELINE;
      const segments = data.types
        .filter(t => (m.by_type[t.hard_type] ?? 0) > 0)
        .map(t => {
          const h = scale(m.by_type[t.hard_type] ?? 0);
          top -= h;
          return {y: top, h, color: TYPE_COLOR[t.hard_type]};
        });
      let label: string | null = null;
      if ((mm === 1 || i === 0 || mm % 3 === 1) && i - lastLabel >= 3) {
        label = mm === 1 || i === 0 ? `${MONTHS[mm - 1]} ${String(y).slice(2)}` : MONTHS[mm - 1];
        lastLabel = i;
      }
      const parts = data.types
        .filter(t => m.by_type[t.hard_type])
        .map(t => `${typeLabel(t.hard_type)} ${formatEuro(m.by_type[t.hard_type])}`);
      return {
        x: i * step + 3,
        label,
        segments,
        title: `${MONTHS[mm - 1]} ${y} — ${formatEuro(totals[i])}${parts.length ? ` (${parts.join(', ')})` : ''}`,
      };
    });
  }
}
