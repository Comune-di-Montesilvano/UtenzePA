import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, OnChanges, OnInit, Output} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {MatDialog} from '@angular/material/dialog';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatInputModule} from '@angular/material/input';
import {MatSelectModule} from '@angular/material/select';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatChipsModule} from '@angular/material/chips';
import {Observable, Subject, catchError, debounceTime, forkJoin, map, of, shareReplay, tap} from 'rxjs';
import {FilterableSelectComponent} from '../filterable-select.component';
import {TypeChipComponent} from '../type-chip.component';
import type {TOption} from '../../types/option.interface';
import {BOOL_OPTIONS} from './filter-def';
import type {FilterChip, FilterDef, FilterValues} from './filter-def';
import {clearKey, countAdvanced, facetOptions, initialValues, toChips} from './filter-values';
import {AdvancedFiltersData, AdvancedFiltersDialogComponent} from './advanced-filters-dialog.component';

// Opzioni oltre questa soglia: select con ricerca.
const LONG_LIST = 12;

// Barra filtri degli elenchi: ricerca libera, select in linea, filtri avanzati, chip dei filtri attivi.
@Component({
  selector: 'app-list-filters',
  standalone: true,
  imports: [FormsModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule,
    MatChipsModule, FilterableSelectComponent, TypeChipComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="lf-bar">
      <mat-form-field class="lf-search" appearance="outline" subscriptSizing="dynamic">
        <mat-icon matIconPrefix>search</mat-icon>
        <input matInput [placeholder]="placeholder" [attr.aria-label]="placeholder" [(ngModel)]="text" (ngModelChange)="text$.next($event)">
      </mat-form-field>
      @for (d of inlineDefs; track d.key) {
        @if (d.type === 'select' && opts(d).length > LONG_LIST) {
          <app-filterable-select class="lf-inline" label="" [placeholder]="d.label" appearance="outline" panelWidth="340px" panelClass="lf-panel" [options]="opts(d)" subscriptSizing="dynamic"
                                 [ngModel]="values[d.key] ?? null" (ngModelChange)="set(d.key, $event)"></app-filterable-select>
        } @else {
          <mat-form-field class="lf-inline" appearance="outline" subscriptSizing="dynamic">
            <mat-select panelClass="lf-panel" [panelWidth]="null" [placeholder]="d.label" [attr.aria-label]="d.label" [ngModel]="values[d.key] ?? null" (ngModelChange)="set(d.key, $event)" [multiple]="d.type === 'multi'">
              @if (typeOptionOf(d); as sel) {
                <mat-select-trigger><app-type-chip [type]="sel.typeChip" [label]="sel.label"></app-type-chip></mat-select-trigger>
              }
              @if (d.type !== 'multi' && d.defaultValue === undefined) { <mat-option [value]="null">(tutti)</mat-option> }
              @for (o of opts(d); track o.value) {
                <mat-option [value]="o.value">@if (o.typeChip) {<app-type-chip [type]="o.typeChip" [label]="o.label"></app-type-chip>} @else {{{ o.label }}}@if (o.count != null) {<span class="lf-count">{{ o.count }}</span>}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }
      }
      <button mat-stroked-button type="button" class="lf-adv" (click)="openAdvanced()" (mouseenter)="prefetchAdvanced()" (focus)="prefetchAdvanced()">
        <mat-icon>filter_list</mat-icon> Filtri{{ advancedCount ? ' (' + advancedCount + ')' : '' }}
      </button>
      <ng-content></ng-content>
    </div>
    @if (chips.length || extraChips.length) {
      <div class="lf-chips">
        <mat-chip-set aria-label="Filtri attivi">
          @for (c of extraChips; track c.key) {
            <mat-chip class="lf-extra" (removed)="extraChipRemoved.emit(c.key)">
              {{ c.text }}
              <button matChipRemove [attr.aria-label]="'Togli ' + c.text"><mat-icon>cancel</mat-icon></button>
            </mat-chip>
          }
          @for (c of chips; track c.key) {
            <mat-chip (removed)="remove(c.key)">
              {{ c.text }}
              <button matChipRemove [attr.aria-label]="'Togli ' + c.text"><mat-icon>cancel</mat-icon></button>
            </mat-chip>
          }
        </mat-chip-set>
        <button mat-button type="button" (click)="reset()">Azzera</button>
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .lf-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
    .lf-search { flex: 1 1 160px; min-width: 150px; }
    .lf-count { margin-left: 8px; color: var(--app-muted); font-size: 0.85em; font-variant-numeric: tabular-nums; }
    .lf-bar mat-form-field { --mat-form-field-outlined-container-shape: 8px; }
    .lf-inline { flex: 0 1 150px; min-width: 120px; }
    .lf-extra { --mdc-chip-elevated-container-color: var(--tone-warn-bg); }
    .lf-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-top: 0.5rem; }
  `],
})
export class ListFiltersComponent implements OnInit, OnChanges {
  @Input({required: true}) defs: FilterDef[] = [];
  @Input() values: FilterValues = {};
  @Input() placeholder = 'Cerca...';
  @Output() valuesChange = new EventEmitter<FilterValues>();
  @Output() quickSearch = new EventEmitter<string>();
  // Chip gestiti dalla pagina, fuori dai FilterDef (es. la segnalazione scelta).
  @Input() extraChips: FilterChip[] = [];
  // Elementi dell'elenco già filtrati: restringono le opzioni dei filtri con facet.
  @Input() items: readonly unknown[] | null = null;
  @Output() extraChipRemoved = new EventEmitter<string>();

  private dialog = inject(MatDialog);
  readonly text$ = new Subject<string>();
  readonly LONG_LIST = LONG_LIST;
  text = '';
  options: Record<string, TOption[]> = {};
  // Opzioni mostrate dei filtri con facet (cache: stesso array finché non cambia nulla).
  private shown: Record<string, TOption[]> = {};
  chips: FilterChip[] = [];
  advancedCount = 0;
  inlineDefs: FilterDef[] = [];
  // Opzioni caricate o in caricamento, per chiave del filtro.
  private loading = new Map<string, Observable<void>>();

  ngOnInit(): void {
    this.text$.pipe(debounceTime(200)).subscribe(t => this.quickSearch.emit(t));
    // Opzioni: statiche subito, caricate una volta; i chip si ricalcolano all'arrivo.
    for (const d of this.defs) {
      if (d.type === 'bool') this.options[d.key] = BOOL_OPTIONS;
      else if (Array.isArray(d.options)) this.options[d.key] = d.options;
    }
    // Subito solo le opzioni dei filtri in linea e di quelli valorizzati (chip):
    // le altre (es. tutte le utenze) all'apertura dei filtri avanzati, per non
    // rallentare il caricamento dell'elenco.
    this.loadNeeded();
    this.refresh();
  }

  ngOnChanges(): void {
    this.inlineDefs = this.defs.filter(d => d.inline);
    if (this.loading.size) this.loadNeeded();
    this.refresh();
  }

  prefetchAdvanced(): void {
    this.load(this.defs).subscribe();
  }

  private loadNeeded(): void {
    const has = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
    for (const d of this.defs) if (d.inline || has(this.values?.[d.key])) this.load([d]).subscribe();
  }

  // Ogni elenco di opzioni arriva per conto suo: uno lento o in errore non blocca gli altri.
  private load(defs: FilterDef[]): Observable<void> {
    const pending = defs.filter(d => typeof d.options === 'function').map(d => {
      let req = this.loading.get(d.key);
      if (!req) {
        req = (d.options as () => Observable<TOption[]>)().pipe(
          catchError(err => {
            console.error(`Errore nel caricamento delle opzioni del filtro "${d.label}":`, err);
            return of([] as TOption[]);
          }),
          tap(opts => {
            this.options = {...this.options, [d.key]: opts};
            this.refresh();
          }),
          map(() => undefined),
          shareReplay(1),
        );
        this.loading.set(d.key, req);
      }
      return req;
    });
    return pending.length ? forkJoin(pending).pipe(map(() => undefined)) : of(undefined);
  }

  // Opzione scelta di un filtro di tipi utenza: nel campo lo stesso chip dell'elenco.
  typeOptionOf(d: FilterDef): TOption | null {
    if (d.type !== 'select') return null;
    const o = this.opts(d).find(x => x.value === this.values[d.key]);
    return o?.typeChip ? o : null;
  }

  opts(d: FilterDef): TOption[] {
    return this.shown[d.key] ?? this.options[d.key] ?? [];
  }

  set(key: string, v: unknown): void {
    this.emit({...this.values, [key]: v});
  }

  remove(key: string): void {
    this.emit(clearKey(this.defs, this.values, key));
  }

  reset(): void {
    for (const c of this.extraChips) this.extraChipRemoved.emit(c.key);
    this.emit(initialValues(this.defs));
  }

  openAdvanced(): void {
    this.load(this.defs).subscribe(() => this.openAdvancedDialog());
  }

  private openAdvancedDialog(): void {
    this.dialog.open<AdvancedFiltersDialogComponent, AdvancedFiltersData, FilterValues | 'clear'>(
      AdvancedFiltersDialogComponent,
      {width: '900px', maxWidth: '95vw', data: {defs: this.defs, values: this.values, options: this.options}},
    ).afterClosed().subscribe(r => {
      if (r === 'clear') this.reset();
      else if (r) this.emit(r);
    });
  }

  private emit(v: FilterValues): void {
    this.values = v;
    this.refresh();
    this.valuesChange.emit(v);
  }

  private refresh(): void {
    this.chips = toChips(this.defs, this.values, this.options);
    this.advancedCount = countAdvanced(this.defs, this.values);
    this.shown = facetOptions(this.defs, this.options, this.values, this.chips, this.items,
      !!this.text.trim() || this.extraChips.length > 0);
  }
}
