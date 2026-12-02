import {Component, Type, ChangeDetectionStrategy, EventEmitter, inject, OnChanges, Output, SimpleChanges, TemplateRef, ViewChild} from '@angular/core';
import {TypeChipComponent} from '../../core/components/type-chip.component';
import {MatTableModule} from '@angular/material/table';
import {MatSortModule} from '@angular/material/sort';
import {MatPaginatorModule} from '@angular/material/paginator';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {ScreenSizeService} from '../../services/screen-size.service';
import {BudgetChapter} from './entity/budget-chapter.entity';
import {ListToolbarComponent} from '../../core/components/list/list-toolbar.component';
import {AbstractDataTableComponent} from '../../core/components/abstract-data-table.component';
import {BudgetChapterEditDialogComponent} from './budget-chapter-edit-dialog.component';
import {ConfirmDialogComponent} from '../../core/components/confirm-dialog.component';
import {ChapterBudgetService} from './chapter-budget.service';
import {ChapterYearSummary} from './chapter-budget.model';
import {formatEuro} from './spending/budget-chapter-spending.service';
import {ACCOUNTING_SOURCE, AccountingStateService} from '../../core/services/accounting-state.service';
import {ListRowDirective} from '../../core/components/list/list-row.directive';
import {RowMenuComponent} from '../../core/components/list/row-menu.component';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import {deletedStatus, OVER_BUDGET_STATUS} from '../../core/helpers/entity-status';
import type {IColumnDef} from '../../core/interfaces/column-def.interface';

@Component({
  selector: 'app-data-table-budget-chapters',
  standalone: true,
  imports: [TypeChipComponent, ListToolbarComponent, 
    MatTableModule,
    MatSortModule,
    MatPaginatorModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressBarModule,
    ListRowDirective,
    RowMenuComponent,
    StatusBadgeComponent
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './data-table-budget-chapters.component.html'
})
export class DataTableBudgetChaptersComponent extends AbstractDataTableComponent<BudgetChapter> implements OnChanges {
  @ViewChild('toolbar', {static: true}) toolbarTpl!: TemplateRef<unknown>;

  private static readonly STORAGE_KEY = 'columns:budget-chapters';

  readonly allColumns: IColumnDef[] = [
    {field: 'chapter_code', header: 'Cod. Capitolo'},
    {field: 'article', header: 'Articolo'},
    {field: 'pdc', header: 'PDC'},
    {field: 'description', header: 'Descrizione'},
    {field: 'utility_types', header: 'Tipi utenza'},
    {field: 'adjusted_budget', header: `Assestato ${new Date().getFullYear()}`},
    {field: 'available', header: `Da impegnare ${new Date().getFullYear()}`},
  ];

  private budget = inject(ChapterBudgetService);
  readonly accountingSource = ACCOUNTING_SOURCE;
  // Import della contabilità acceso: niente capitoli nuovi né cancellazioni di quelli importati.
  accountingActive = false;
  readonly eur = formatEuro;
  readonly year = new Date().getFullYear();
  // Esercizio in corso per capitolo: una chiamata per l'elenco, ricaricata
  // quando l'elenco cambia (es. dopo il Salva di una scheda).
  yearByChapter = new Map<number, ChapterYearSummary>();

  private static readonly DEFAULT_FIELDS = new Set(['chapter_code', 'description', 'utility_types', 'adjusted_budget', 'available']);
  readonly defaultColumns = this.allColumns.filter(c => DataTableBudgetChaptersComponent.DEFAULT_FIELDS.has(c.field));

  selectedColumns: IColumnDef[] = this.loadColumnSelection(
    DataTableBudgetChaptersComponent.STORAGE_KEY, this.allColumns, DataTableBudgetChaptersComponent.DEFAULT_FIELDS
  );

  readonly deletedTag = deletedStatus();
  readonly overBudgetTag = OVER_BUDGET_STATUS;

  get displayedColumns(): string[] {
    return [...this.selectedColumns.map(c => c.field), 'actions'];
  }

  compareColumns = (a: IColumnDef, b: IColumnDef): boolean => a?.field === b?.field;

  onColumnsChange(): void {
    this.saveColumnSelection(DataTableBudgetChaptersComponent.STORAGE_KEY, this.selectedColumns);
  }

  // Una scheda chiusa (anche con Annulla/Chiudi) può aver salvato esercizi:
  // il genitore ricarica le segnalazioni.
  @Output() budgetChanged = new EventEmitter<void>();

  constructor(screen: ScreenSizeService) {
    super(screen);
    inject(AccountingStateService).active$.subscribe(active => this.accountingActive = active);
    this.dialog.afterAllClosed.subscribe(() => {
      this.loadYearSummary();
      this.budgetChanged.emit();
    });
  }

  // Riepilogo dell'anno: al primo giro e a fine di ogni caricamento dal server,
  // non a ogni filtro locale (ricerca rapida, segnalazioni).
  override ngOnChanges(changes?: SimpleChanges): void {
    super.ngOnChanges();
    const loaded = changes?.['loading']?.previousValue === true && !this.loading;
    if (changes?.['data']?.firstChange || loaded) this.loadYearSummary();
  }

  private loadYearSummary(): void {
    this.budget.yearSummary(new Date().getFullYear()).subscribe({
      next: rows => this.yearByChapter = new Map(rows.map(r => [r.budget_chapter_id, r])),
      error: err => console.error('Errore caricamento riepilogo esercizio:', err),
    });
  }

  override itemInstance(): BudgetChapter {
    return BudgetChapter.create();
  }

  // Scheda capitolo (entity-sheet): dialog ad altezza fissa.
  protected override useSheet(): boolean {
    return true;
  }

  override editDialogComponent(): Type<unknown> {
    return BudgetChapterEditDialogComponent;
  }

  protected override entityLabel(): string {
    return 'capitolo';
  }

  protected override sheetRoute(): string {
    return '/budget-chapter';
  }

  override openDeleteDialog(entity: BudgetChapter): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Elimina Capitolo',
        message: `Sei sicuro di voler eliminare l'anagrafica ${entity.chapter_code}?`,
        confirmLabel: 'Elimina',
        danger: true
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onDelete.emit(entity);
    });
  }

  override restoreItem(entity: BudgetChapter): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Ripristina Capitolo',
        message: `Riattiva Capitolo ${entity.chapter_code}?`,
        confirmLabel: 'Ripristina'
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onRestore.emit(entity);
    });
  }
}
