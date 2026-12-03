import {AfterViewInit, Component, EventEmitter, inject, Input, OnChanges, OnInit, Output, Type, ViewChild, ChangeDetectionStrategy} from '@angular/core';
import {MatTableDataSource} from '@angular/material/table';
import {MatSort, SortDirection} from '@angular/material/sort';
import {listSortData, readSavedSort, saveSort} from '../helpers/list-sort';
import {MatPaginator, PageEvent} from '@angular/material/paginator';
import {MatDialog} from '@angular/material/dialog';
import {ConfirmDialogComponent, ConfirmDialogData} from './confirm-dialog.component';
import {ScreenSizeService} from '../../services/screen-size.service';
import {isSheetRefresh, sheetDialogConfig} from './entity-sheet/sheet-utils';
import type {IColumnDef} from '../interfaces/column-def.interface';

export interface EditDialogData<T> {
  mode: 'create' | 'edit';
  item: T;
}

// MatDialog di default centra verticalmente sul contenuto attuale: ogni
// cambio di altezza (es. cambio tab) farebbe saltare il dialog su/giù. Un
// top fisso non si sposta mai. Vale per le anagrafiche semplici; le schede
// entità (immobile, utenza, impianto, contratti) usano invece
// sheetDialogConfig (altezza fissa, entity-sheet/sheet-utils.ts).
export const EDIT_DIALOG_POSITION = {top: '5vh'};

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  template: ''
})
export abstract class AbstractDataTableComponent<T extends { id: any; name?: string }> implements OnInit, OnChanges, AfterViewInit {

  @Input() data: T[] = [];
  @Input() loading: boolean = false;

  @Output() onSave = new EventEmitter<T>();
  @Output() onDelete = new EventEmitter<T>();
  @Output() onCreate = new EventEmitter<T>();
  @Output() onRestore = new EventEmitter<T>();
  // Scheda chiusa senza salvare ma con modifiche già salvate da un suo tab.
  @Output() onRefresh = new EventEmitter<void>();

  @ViewChild(MatSort) sort?: MatSort;
  @ViewChild(MatPaginator) paginator?: MatPaginator;

  protected dialog = inject(MatDialog);
  dataSource = new MatTableDataSource<T>([]);

  height: number = 0;
  rowHeight: number = 0;

  private _resetPagingTrigger: number = 0;

  readonly rowsPerPageOptions: number[] = [25, 50, 100];
  pageSize = 25;

  @Input()
  set resetPagingTrigger(value: number) {
    this._resetPagingTrigger = value;
    if (this.paginator && this._resetPagingTrigger > 0) {
      this.paginator.firstPage();
    }
  }

  protected constructor(protected screen: ScreenSizeService) {
    // Ordinamento comune (vuoti in fondo, numeri in forma di testo come numeri,
    // testo in ordine italiano) sui valori di sortingDataAccessor.
    this.dataSource.sortData = listSortData<T>((item, column) => this.dataSource.sortingDataAccessor(item, column));
  }

  ngOnInit() {
    this.pageSize = this.readPageSize();
    this.readSort();
    this.screen.screenHeight$.subscribe(h => {
      this.height = h;
      this.rowHeight = this.height / 10;
    });
  }

  ngOnChanges() {
    this.dataSource.data = this.data;
  }

  ngAfterViewInit() {
    if (this.sort) {
      this.rememberSort(this.sort);
      this.dataSource.sort = this.sort;
    }
    if (this.paginator) this.dataSource.paginator = this.paginator;
  }

  // Ultima riga aperta: resta segnata nell'elenco dopo la chiusura della scheda.
  lastOpenedId: unknown = null;

  // Rotta della pagina che apre la scheda con ?selectedId= (Ctrl+clic, clic
  // centrale = nuova scheda del browser). null = niente apertura in nuova scheda.
  protected sheetRoute(): string | null {
    return null;
  }

  rowLink(item: T): string | null {
    const route = this.sheetRoute();
    return route ? `${route}?selectedId=${item.id}` : null;
  }

  // Ordinamento ricordato per elenco, come le righe per pagina: il template
  // lo applica con [matSortActive]/[matSortDirection] (impostarlo dopo la
  // prima verifica della vista darebbe NG0100).
  savedSort: {active: string; direction: SortDirection} = {active: '', direction: ''};

  // Ordinamento quando l'utente non ne ha scelto uno (es. fatture per data).
  protected defaultSort: {active: string; direction: SortDirection} = {active: '', direction: ''};

  private readSort(): void {
    const saved = readSavedSort(this.listKey());
    this.savedSort = saved.active ? saved : this.defaultSort;
  }

  private rememberSort(sort: MatSort): void {
    sort.sortChange.subscribe(s => saveSort(this.listKey(), s));
  }

  // Chiave dell'elenco per le preferenze salvate (righe per pagina).
  protected listKey(): string {
    return this.entityLabel();
  }

  private readPageSize(): number {
    try {
      const n = Number(localStorage.getItem(`list-page-size:${this.listKey()}`));
      return this.rowsPerPageOptions.includes(n) ? n : 25;
    } catch {
      return 25;
    }
  }

  onPage(e: PageEvent): void {
    if (e.pageSize === this.pageSize) return;
    this.pageSize = e.pageSize;
    try {
      localStorage.setItem(`list-page-size:${this.listKey()}`, String(e.pageSize));
    } catch {
      // storage non disponibile: vale solo per questa sessione
    }
  }

  restoreItem(entity: T): void {
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: `Ripristina ${this.entityLabel()}`,
        message: `Riattiva ${this.entityLabel()} ${entity.name ?? ''}?`,
        confirmLabel: 'Ripristina'
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onRestore.emit(entity);
    });
  }

  openDeleteDialog(entity: T): void {
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: `Elimina ${this.entityLabel()}`,
        message: `Elimina ${this.entityLabel()} ${entity.name ?? ''}?`,
        confirmLabel: 'Elimina',
        danger: true
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onDelete.emit(entity);
    });
  }

  openCreateDialog(): void {
    const data: EditDialogData<T> = {mode: 'create', item: this.itemInstance()};
    this.dialog.open<unknown, EditDialogData<T>, T | undefined>(this.editDialogComponent(), this.dialogConfig(data))
      .afterClosed().subscribe(result => {
        if (result) this.onCreate.emit(result);
      });
  }

  openEditDialog(item: T): void {
    this.lastOpenedId = item.id;
    const data: EditDialogData<T> = {mode: 'edit', item: {...item}};
    this.dialog.open<unknown, EditDialogData<T>, T | undefined>(this.editDialogComponent(), this.dialogConfig(data))
      .afterClosed().subscribe(result => {
        if (isSheetRefresh(result)) this.onRefresh.emit();
        else if (result) this.onSave.emit(result);
      });
  }

  // Le entità con scheda (immobile, utenza, contratti) usano il dialog ad
  // altezza fissa; le anagrafiche semplici restano col dialog classico.
  protected useSheet(): boolean {
    return false;
  }

  private dialogConfig(data: EditDialogData<T>) {
    return this.useSheet()
      ? sheetDialogConfig(data, this.dialog.openDialogs.length)
      : {width: this.editDialogWidth(), maxWidth: this.editDialogWidth(), position: EDIT_DIALOG_POSITION, data};
  }

  abstract itemInstance(): T;

  abstract editDialogComponent(): Type<unknown>;

  // MatDialog di default applica max-width: 560px (MDC) indipendentemente da `width` — va
  // sovrascritto esplicitamente, altrimenti un `width` più largo viene clampato silenziosamente.
  protected editDialogWidth(): string {
    return '1150px';
  }

  /** Etichetta minuscola dell'entità usata nei messaggi dei dialog generici (es. "finalità d'uso"). */
  protected abstract entityLabel(): string;

  // Override in subclass to provide cell values for CSV export.
  protected exportCellValue(_item: T, _field: string): string {
    return '';
  }

  getNestedValue(obj: unknown, path: string): unknown {
    return path.split('.').reduce((acc: unknown, key: string) =>
      acc != null ? (acc as Record<string, unknown>)[key] : null, obj);
  }

  exportToCSV(columns: IColumnDef[], filename: string): void {
    const BOM = '\uFEFF';
    const sep = ';';
    const headers = columns.map(c => `"${c.header}"`).join(sep);
    const rows = this.data.map(item =>
      columns.map(c => `"${this.exportCellValue(item, c.field).replace(/"/g, '""')}"`).join(sep)
    );
    const csv = BOM + [headers, ...rows].join('\r\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  protected loadColumnSelection(storageKey: string, allColumns: IColumnDef[], defaultFields: Set<string>): IColumnDef[] {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const fields: string[] = JSON.parse(raw);
        const selected = fields
          .map(f => allColumns.find(c => c.field === f))
          .filter((c): c is IColumnDef => c != null);
        if (selected.length > 0) return selected;
      }
    } catch {
      // corrupted storage — fall through to default
    }
    return allColumns.filter(c => defaultFields.has(c.field));
  }

  protected saveColumnSelection(storageKey: string, selectedColumns: IColumnDef[]): void {
    localStorage.setItem(storageKey, JSON.stringify(selectedColumns.map(c => c.field)));
  }

  protected resolveOnRelation<D extends object>(relation: keyof D, prop: keyof D, data?: D): any {
    return data?.[relation] != null ? (data[prop] ?? null) : null;
  }
}
