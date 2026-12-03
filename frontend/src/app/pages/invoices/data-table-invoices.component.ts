import {Component, Type, ChangeDetectionStrategy, inject, TemplateRef, ViewChild} from '@angular/core';
import {RowMenuComponent} from '../../core/components/list/row-menu.component';
import {ListRowDirective} from '../../core/components/list/list-row.directive';
import {compareSortValues} from '../../core/helpers/list-sort';
import {MatTableModule} from '@angular/material/table';
import {MatSort, MatSortModule} from '@angular/material/sort';
import {MatPaginatorModule} from '@angular/material/paginator';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {MatSelectModule} from '@angular/material/select';
import {MatFormFieldModule} from '@angular/material/form-field';
import {FormsModule} from '@angular/forms';
import {DatePipe} from '@angular/common';
import {ScreenSizeService} from '../../services/screen-size.service';
import {InvoicesService} from './invoices.service';
import {Invoice} from './entity/invoice.entity';
import {ListToolbarComponent} from '../../core/components/list/list-toolbar.component';
import {AbstractDataTableComponent} from '../../core/components/abstract-data-table.component';
import {InvoiceEditDialogComponent} from './invoice-edit-dialog.component';
import {ConfirmDialogComponent} from '../../core/components/confirm-dialog.component';
import {FormatAmountPipe} from '../../core/pipes/format-amount.pipe';
import {ExportHelper} from '../../core/helpers/export.helper';
import {partyName} from '../../core/helpers/party-name.helper';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import {CREDIT_NOTE_BADGE, deletedStatus, isCreditNote} from '../../core/helpers/entity-status';
import {SDI_STATUS_LABELS, sdiStatusBadge} from './sdi-status';
import {paymentStatusBadge, paymentStatusLabel} from './payment-status';
import type {IColumnDef} from '../../core/interfaces/column-def.interface';
import {formatNumber} from '../../core/helpers/number-format';

@Component({
  selector: 'app-data-table-invoices',
  standalone: true,
  imports: [ListRowDirective, RowMenuComponent, ListToolbarComponent, 
    MatTableModule, MatSortModule, MatPaginatorModule, MatButtonModule, MatIconModule,
    MatTooltipModule, MatProgressBarModule, MatSelectModule, MatFormFieldModule, FormsModule,
    DatePipe, FormatAmountPipe, StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './data-table-invoices.component.html'
})
export class DataTableInvoicesComponent extends AbstractDataTableComponent<Invoice> {
  @ViewChild('toolbar', {static: true}) toolbarTpl!: TemplateRef<unknown>;
  readonly deletedTag = deletedStatus();
  readonly partyName = partyName;
  readonly creditNoteBadge = CREDIT_NOTE_BADGE;
  readonly isCreditNote = isCreditNote;
  readonly sdiStatusBadge = sdiStatusBadge;
  readonly paymentStatusBadge = paymentStatusBadge;

  readonly allColumns: IColumnDef[] = [
    {field: 'invoice_id', header: 'Numero', minWidth: '120px'},
    {field: 'protocol_number', header: 'N. Protocollo', minWidth: '120px'},
    {field: 'invoice_date', header: 'Data', minWidth: '120px'},
    {field: 'total_amount', header: 'Totale', minWidth: '120px'},
    {field: 'net_amount_excl_vat', header: 'Imponibile', minWidth: '120px'},
    {field: 'contratto.cig_contract', header: 'CIG', minWidth: '200px'},
    {field: 'contratto.supplier', header: 'Fornitore', minWidth: '150px'},
    {field: 'chapters', header: 'Capitoli', minWidth: '180px'},
    {field: 'utilities_count', header: 'Utenze', minWidth: '80px'},
    {field: 'payment_status', header: 'Pagamento', minWidth: '130px'},
    {field: 'sdi_status', header: 'Stato SDI', minWidth: '130px'},
    {field: 'notes_on_invoices', header: 'Note', minWidth: '200px'},
  ];

  // Colonne non più in tabella (vuote o di dettaglio) ma ancora nel CSV.
  private readonly exportOnlyColumns: IColumnDef[] = [
    {field: 'last_invoice_arrears', header: 'Morosità', minWidth: '120px'},
  ];

  private readonly defaultVisibleFields = new Set([
    'invoice_id', 'invoice_date', 'contratto.supplier', 'total_amount', 'contratto.cig_contract',
    'chapters', 'payment_status', 'sdi_status',
  ]);

  private static readonly STORAGE_KEY = 'columns:invoices:v2';
  // Di default le più recenti in alto.
  protected override defaultSort = {active: 'invoice_date', direction: 'desc' as const};
  private readonly invoices = inject(InvoicesService);

  selectedColumns: IColumnDef[] = this.loadColumnSelection(
    DataTableInvoicesComponent.STORAGE_KEY, this.allColumns, this.defaultVisibleFields
  );


  get displayedColumns(): string[] {
    return [...this.selectedColumns.map(c => c.field), 'actions'];
  }

  compareColumns = (a: IColumnDef, b: IColumnDef): boolean => a?.field === b?.field;

  onColumnsChange(): void {
    this.saveColumnSelection(DataTableInvoicesComponent.STORAGE_KEY, this.selectedColumns);
  }

  constructor(screen: ScreenSizeService) {
    super(screen);
    // Custom sort fedele all'originale PrimeNG customSort(event): path annidati
    // (es. "utility.utility_id") + confronto stringhe con localeCompare('it') + fallback
    // numerico. MatTableDataSource.sortingDataAccessor restituisce un solo valore comparabile
    // per colonna e usa un ordinamento lessicografico non locale-aware: per riprodurre
    // fedelmente il comparator originale (che riceveva sia v1 sia v2) è necessario sovrascrivere
    // sortData, l'unico hook di MatTableDataSource che riceve l'intero array e può applicare un
    // Array.prototype.sort con comparator a due argomenti.
    this.dataSource.sortData = (data: Invoice[], sort: MatSort): Invoice[] => {
      const active = sort.active;
      const direction = sort.direction;
      if (!active || direction === '') return data;
      const order = direction === 'asc' ? 1 : -1;
      // Fornitore: si ordina per nome del soggetto, non per l'oggetto.
      const getVal = (obj: any, path: string): any => path === 'contratto.supplier'
        ? this.supplierOf(obj) || null
        : path.split('.').reduce((acc: any, key: string) => acc?.[key], obj);
      const cmp = (a: Invoice, b: Invoice): number => compareSortValues(getVal(a, active), getVal(b, active), order);
      // Di default le più recenti in alto; a parità di data l'ultima inserita prima.
      const tieBreak = (a: Invoice, b: Invoice): number => active === 'invoice_date' ? order * (a.id - b.id) : 0;
      return [...data].sort((a, b) => cmp(a, b) || tieBreak(a, b));
    };
  }

  protected override exportCellValue(item: Invoice, field: string): string {
    switch (field) {
      case 'invoice_date':
        return ExportHelper.formatDate(item.invoice_date);
      case 'net_amount_excl_vat':
        return item.net_amount_excl_vat != null
          ? formatNumber(item.net_amount_excl_vat, 2, 2)
          : '';
      case 'last_invoice_arrears':
        return item.last_invoice_arrears != null
          ? formatNumber(item.last_invoice_arrears, 2, 2)
          : '';
      case 'total_amount':
        return item.total_amount != null
          ? formatNumber(Number(item.total_amount), 2, 2)
          : '';
      case 'contratto.supplier':
        return this.supplierOf(item);
      case 'chapters':
        return this.chaptersOf(item);
      case 'sdi_status':
        return item.sdi_status ? SDI_STATUS_LABELS[item.sdi_status] : '';
      case 'utilities_count':
        return String(this.utilitiesCountOf(item));
      case 'payment_status':
        return paymentStatusLabel(item.payment_status, item.paid_on);
      default:
        return String(this.getNestedValue(item, field) ?? '');
    }
  }

  override exportToCSV(): void {
    super.exportToCSV([...this.allColumns, ...this.exportOnlyColumns], 'fatture');
  }

  override itemInstance(): Invoice {
    return Invoice.create();
  }

  override editDialogComponent(): Type<unknown> {
    return InvoiceEditDialogComponent;
  }

  // La fattura è una scheda (shell entity-sheet), non un dialog a larghezza fissa.
  protected override useSheet(): boolean {
    return true;
  }

  // Fornitore della fattura, altrimenti quello del contratto.
  supplierOf(item: Invoice): string {
    return partyName(item.supplier ?? item.contratto?.supplier);
  }

  // Capitoli degli impegni delle quote della fattura (distinti); dall'elenco
  // leggero arrivano già calcolati.
  chaptersOf(item: Invoice): string {
    if (item.chapters !== undefined) return item.chapters;
    const labels = new Set((item.commitmentShares ?? [])
      .map(s => s.commitment?.budgetChapter)
      .filter(c => !!c)
      .map(c => `${c!.chapter_code}/${c!.article ?? 0}`));
    return [...labels].join(', ');
  }

  utilitiesCountOf(item: Invoice): number {
    if (item.utilities_count !== undefined) return item.utilities_count;
    return new Set((item.lines ?? []).map(l => l.utility_id_fk).filter(v => v !== null && v !== undefined)).size;
  }

  protected override entityLabel(): string {
    return 'Fattura';
  }

  // La riga dell'elenco è leggera (senza righe né quote): la scheda parte dalla
  // fattura completa, altrimenti un Salva svuoterebbe le righe.
  override openEditDialog(item: Invoice): void {
    if (item.lines !== undefined) {
      super.openEditDialog(item);
      return;
    }
    this.invoices.getById(item.id).subscribe(full => super.openEditDialog(full));
  }

  override openDeleteDialog(entity: Invoice): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Elimina Fattura',
        message: `Sei sicuro di voler eliminare la Fattura ${entity.invoice_id}?`,
        confirmLabel: 'Elimina',
        danger: true
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onDelete.emit(entity);
    });
  }

  override restoreItem(entity: Invoice): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Ripristina Fattura',
        message: `Riattiva Fattura ${entity.invoice_id}?`,
        confirmLabel: 'Ripristina'
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onRestore.emit(entity);
    });
  }

  protected override sheetRoute(): string {
    return '/invoices';
  }
}
