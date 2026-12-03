import {Component, Type, ChangeDetectionStrategy, TemplateRef, ViewChild} from '@angular/core';
import {deletedStatus} from '../../core/helpers/entity-status';
import {TypeChipComponent} from '../../core/components/type-chip.component';
import {RowMenuComponent} from '../../core/components/list/row-menu.component';
import {ListRowDirective} from '../../core/components/list/list-row.directive';
import {DatePipe} from '@angular/common';
import {MatTableModule} from '@angular/material/table';
import {MatSortModule} from '@angular/material/sort';
import {MatPaginatorModule} from '@angular/material/paginator';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {ScreenSizeService} from '../../services/screen-size.service';
import {ConsipAgreement} from './entity/consip-agreement.entity';
import {ListToolbarComponent} from '../../core/components/list/list-toolbar.component';
import {AbstractDataTableComponent} from '../../core/components/abstract-data-table.component';
import {ConsipAgreementSheetComponent} from './consip-agreement-sheet.component';
import {ConfirmDialogComponent} from '../../core/components/confirm-dialog.component';
import {BooleanYesNoPipe} from '../../core/pipes/boolean-yes-no-pipe';
import {partyName} from '../../core/helpers/party-name.helper';
import type {IColumnDef} from '../../core/interfaces/column-def.interface';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import {agreementBadge, compareAgreements, SUPPLY_KIND_LABEL} from './agreement-status';

@Component({
  selector: 'app-data-table-consip-agreement',
  standalone: true,
  imports: [TypeChipComponent, ListRowDirective, RowMenuComponent, ListToolbarComponent, 
    DatePipe,
    MatTableModule,
    MatSortModule,
    MatPaginatorModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressBarModule,
    BooleanYesNoPipe,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './data-table-consip-agreement.component.html'
})
export class DataTableConsipAgreementComponent extends AbstractDataTableComponent<ConsipAgreement> {
  @ViewChild('toolbar', {static: true}) toolbarTpl!: TemplateRef<unknown>;
  readonly deletedTag = deletedStatus();
  readonly partyName = partyName;
  readonly badge = agreementBadge;
  readonly kindLabel = SUPPLY_KIND_LABEL;

  private static readonly STORAGE_KEY = 'columns:consip-agreement';
  // Di default: attive, poi con contratti in corso, poi per scadenza (compareAgreements).
  protected override defaultSort = {active: 'status', direction: 'asc' as const};

  readonly allColumns: IColumnDef[] = [
    {field: 'name', header: 'Nome'},
    {field: 'status', header: 'Stato'},
    {field: 'kind', header: 'Tipo'},
    {field: 'supplier', header: 'Fornitore'},
    {field: 'cig_master', header: 'CIG Master'},
    {field: 'activation_date', header: 'Attivazione'},
    {field: 'expiration_date', header: 'Aderibile fino al'},
    {field: 'safeguard', header: 'Salvaguardia'},
  ];

  selectedColumns: IColumnDef[] = this.loadColumnSelection(
    DataTableConsipAgreementComponent.STORAGE_KEY, this.allColumns, new Set(['name', 'status', 'kind', 'supplier', 'cig_master', 'activation_date', 'expiration_date'])
  );

  get displayedColumns(): string[] {
    return [...this.selectedColumns.map(c => c.field), 'actions'];
  }

  compareColumns = (a: IColumnDef, b: IColumnDef): boolean => a?.field === b?.field;

  onColumnsChange(): void {
    this.saveColumnSelection(DataTableConsipAgreementComponent.STORAGE_KEY, this.selectedColumns);
  }

  constructor(screen: ScreenSizeService) {
    super(screen);
    this.dataSource.sortingDataAccessor = (a: ConsipAgreement, column: string): string | number =>
      column === 'supplier' ? partyName(a.supplier) : (this.getNestedValue(a, column) ?? '') as string | number;
    // Colonna Stato: ordine per stato e poi per scadenza, non alfabetico.
    const base = this.dataSource.sortData;
    this.dataSource.sortData = (data, sort) => sort.active === 'status' && sort.direction
      ? [...data].sort((a, b) => (sort.direction === 'asc' ? 1 : -1) * compareAgreements(a, b))
      : base(data, sort);
  }

  override itemInstance(): ConsipAgreement {
    return ConsipAgreement.create();
  }

  protected override useSheet(): boolean {
    return true;
  }

  override editDialogComponent(): Type<unknown> {
    return ConsipAgreementSheetComponent;
  }

  protected override entityLabel(): string {
    return 'convenzione CONSIP';
  }

  override openDeleteDialog(entity: ConsipAgreement): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Elimina convenzione',
        message: `Eliminare convenzione ${entity.name}?`,
        confirmLabel: 'Elimina',
        danger: true
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onDelete.emit(entity);
    });
  }

  override restoreItem(entity: ConsipAgreement): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Ripristina convenzione',
        message: `Riattiva convenzione ${entity.name}?`,
        confirmLabel: 'Ripristina'
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onRestore.emit(entity);
    });
  }
}
