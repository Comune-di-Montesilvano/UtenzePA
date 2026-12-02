import {Component, Type, ChangeDetectionStrategy, EventEmitter, inject, Output, TemplateRef, ViewChild} from '@angular/core';
import {DatePipe} from '@angular/common';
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
import {ScreenSizeService} from '../../services/screen-size.service';
import {Utility} from './entity/utility.entity';
import {ListToolbarComponent} from '../../core/components/list/list-toolbar.component';
import {AbstractDataTableComponent} from '../../core/components/abstract-data-table.component';
import {UtilityEditDialogComponent} from './utility-edit-dialog.component';
import {ConfirmDialogComponent} from '../../core/components/confirm-dialog.component';
import {EntityNavigatorService} from '../../core/services/entity-navigator.service';
import {ExpireState} from './enum/expire-state.enum';
import {ExportHelper} from '../../core/helpers/export.helper';
import {FormatAmountPipe} from '../../core/pipes/format-amount.pipe';
import {partyName} from '../../core/helpers/party-name.helper';
import {
  costStatus, deletedStatus, disconnectableStatus, expiryStatus, isTransferredUtility, maintenanceStatus,
  METER_REMOVED_STATUS,
} from '../../core/helpers/entity-status';
import {ListRowDirective} from '../../core/components/list/list-row.directive';
import {RowMenuComponent} from '../../core/components/list/row-menu.component';
import {formatNumber} from '../../core/helpers/number-format';
import {compareSortValues} from '../../core/helpers/list-sort';
import {areraLabel, GAS_USE_CATEGORY_LABEL} from './arera-category';
import {INTERNET_TECHNOLOGY_LABEL} from './internet-technology';
import {TypeChipComponent} from '../../core/components/type-chip.component';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import type {IColumnDef} from '../../core/interfaces/column-def.interface';

@Component({
  selector: 'app-data-table-utilities',
  standalone: true,
  imports: [ListToolbarComponent, 
    MatTableModule, MatSortModule, MatPaginatorModule, MatButtonModule, MatIconModule,
    MatTooltipModule, MatProgressBarModule, MatSelectModule, MatFormFieldModule, FormsModule,
    ListRowDirective, RowMenuComponent, TypeChipComponent, FormatAmountPipe, DatePipe, StatusBadgeComponent
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './data-table-utilities.component.html'
})
export class DataTableUtilitiesComponent extends AbstractDataTableComponent<Utility> {
  // Una scheda collegata (es. immobile) salvata dalla riga: l'elenco va ricaricato.
  @Output() changed = new EventEmitter<void>();
  // Pulsanti dell'elenco (colonne, esporta, nuova): la pagina li mette nella barra dei filtri.
  @ViewChild('toolbar', {static: true}) toolbarTpl!: TemplateRef<unknown>;
  readonly partyName = partyName;
  readonly areraLabel = areraLabel;
  readonly costStatus = costStatus;
  readonly isTransferred = isTransferredUtility;
  readonly maintenanceStatus = maintenanceStatus;
  private navigator = inject(EntityNavigatorService);

  readonly allColumns: IColumnDef[] = [
    {field: 'utility_id', header: 'POD/PDR', minWidth: '180px'},
    {field: 'utilityType.name', header: 'Tipo Utenza', minWidth: '150px'},
    {field: 'supplier', header: 'Fornitore', minWidth: '150px'},
    {field: 'asset.asset_name', header: 'Fabbricato Associato', minWidth: '150px'},
    {field: 'plants', header: 'Impianto', minWidth: '150px'},
    {field: 'cost_info', header: 'A carico di', minWidth: '170px'},
    {field: 'meter_number', header: 'Numero Contatore', minWidth: '120px'},
    {field: 'utility_code', header: 'Codice cliente fornitore', minWidth: '150px'},
    {field: 'supplier_address', header: 'Indirizzo Fornitura', minWidth: '150px'},
    {field: 'consipAgreement.name', header: 'Convenzione CONSIP', minWidth: '120px'},
    {field: 'cig_contract', header: 'CIG Contratto', minWidth: '150px'},
    {field: 'arera_category', header: 'Tipologia ARERA', minWidth: '160px'},
    {field: 'internet_technology', header: 'Tecnologia internet', minWidth: '140px'},
    {field: 'power_kw_electric', header: 'Potenza (kW)', minWidth: '100px'},
    {field: 'voltage_kw_electric', header: 'Tensione (V / kV)', minWidth: '100px'},
    {field: 'supplier_plant_code', header: 'Codice impianto fornitore', minWidth: '150px'},
    {field: 'phase_type_electric', header: 'Tipo Fase', minWidth: '100px'},
    {field: 'estimated_annual_consumption', header: 'Consumo annuo presunto', minWidth: '150px'},
    {field: 'actual_consumption', header: 'Consumo effettivo', minWidth: '150px'},
    {field: 'security_deposit', header: 'Deposito Cauzionale', minWidth: '120px'},
    {field: 'disconnectable', header: 'Disalimentabilità', minWidth: '120px'},
    {field: 'maintenance_info', header: 'Manutenzione', minWidth: '150px'},
    {field: 'budgetChapter.description', header: 'Capitolo di Spesa', minWidth: '200px'},
    {field: 'asset.parties', header: 'Controparti', minWidth: '180px'},
    {field: 'notes', header: 'Note', minWidth: '200px'},
  ];

  // Colonne non più in tabella (vuote o ripetute) ma ancora nel CSV: l'export resta completo.
  private readonly exportOnlyColumns: IColumnDef[] = [
    {field: 'utilityType.description', header: 'Tipo Uso Contatore', minWidth: '120px'},
    {field: 'consip_order', header: 'Numero ordine (ODA)', minWidth: '120px'},
    {field: 'wbs_gas_element', header: 'Elemento WBS Gas', minWidth: '120px'},
    {field: 'water_concession', header: 'Concessione acqua', minWidth: '120px'},
    {field: 'supply_active', header: 'Fornitura Attiva', minWidth: '120px'},
    {field: 'supply_start_date', header: 'Decorrenza fornitura', minWidth: '120px'},
    {field: 'supply_expiry_date', header: 'Scadenza affidamento', minWidth: '120px'},
    {field: 'management_expiry_date', header: 'Scadenza Gestione', minWidth: '120px'},
    {field: 'takeover_termination_date', header: 'Data voltura/cessazione', minWidth: '120px'},
    {field: 'latitude', header: 'Latitudine', minWidth: '100px'},
    {field: 'longitude', header: 'Longitudine', minWidth: '100px'},
    {field: 'reported_consumption_year', header: 'Consumo annuo comunicato', minWidth: '150px'},
    {field: 'expiryStatus', header: 'Stato', minWidth: '120px'},
  ];

  private readonly defaultVisibleFields = new Set([
    'utility_id', 'utilityType.name', 'supplier',
    'asset.asset_name', 'plants', 'cost_info',
  ]);

  private static readonly STORAGE_KEY = 'columns:utilities';

  selectedColumns: IColumnDef[] = this.loadColumnSelection(
    DataTableUtilitiesComponent.STORAGE_KEY, this.allColumns, this.defaultVisibleFields
  );

  get displayedColumns(): string[] {
    return [...this.selectedColumns.map(c => c.field), 'actions'];
  }

  compareColumns = (a: IColumnDef, b: IColumnDef): boolean => a?.field === b?.field;

  onColumnsChange(): void {
    this.saveColumnSelection(DataTableUtilitiesComponent.STORAGE_KEY, this.selectedColumns);
  }

  constructor(screen: ScreenSizeService) {
    super(screen);
    // Custom sort fedele all'originale PrimeNG customSort(event): path annidati (es.
    // "utilityType.name") + confronto stringhe con localeCompare('it') + fallback numerico, con
    // caso speciale per la colonna virtuale "asset.parties" (ordina sulla stringa concatenata
    // dei nomi delle parti, non su un campo diretto dell'entity — la stessa logica usata da
    // exportCellValue/getPartiesNames più sotto). MatTableDataSource.sortingDataAccessor
    // restituisce un solo valore per colonna e non può applicare un comparator locale-aware a due
    // argomenti: si sovrascrive sortData, l'unico hook che riceve l'intero array e un comparator
    // a due argomenti (stesso pattern di DataTableInvoicesComponent, Gruppo D).
    this.dataSource.sortData = (data: Utility[], sort: MatSort): Utility[] => {
      const active = sort.active;
      const direction = sort.direction;
      if (!active || direction === '') return data;
      const order = direction === 'asc' ? 1 : -1;

      if (active === 'plants') {
        return [...data].sort((a, b) =>
          order * this.plantNames(a).toLowerCase().localeCompare(this.plantNames(b).toLowerCase(), 'it')
        );
      }

      if (active === 'asset.asset_name') {
        return [...data].sort((a, b) =>
          order * this.assetNames(a).toLowerCase().localeCompare(this.assetNames(b).toLowerCase(), 'it')
        );
      }

      if (active === 'maintenance_info') {
        return [...data].sort((a, b) =>
          order * this.maintenanceLabel(a).toLowerCase().localeCompare(this.maintenanceLabel(b).toLowerCase(), 'it')
        );
      }

      if (active === 'cost_info') {
        return [...data].sort((a, b) =>
          order * this.payerLabel(a).toLowerCase().localeCompare(this.payerLabel(b).toLowerCase(), 'it')
        );
      }

      if (active === 'asset.parties') {
        return [...data].sort((a, b) =>
          order * this.getPartiesNames(a).toLowerCase().localeCompare(this.getPartiesNames(b).toLowerCase(), 'it')
        );
      }

      // Fornitore: si ordina per nome del soggetto, non per l'oggetto.
      const getVal = (obj: any, path: string): any => path === 'supplier'
        ? partyName(obj.supplier) || null
        : path.split('.').reduce((acc: any, key: string) => acc?.[key], obj);
      return [...data].sort((a, b) => compareSortValues(getVal(a, active), getVal(b, active), order));
    };
  }

  // A carico di: stato calcolato + intestatario (o parti del contratto con voltura).
  payerName(utility: Utility): string {
    const info = utility.cost_info;
    return info?.holder?.name ?? '';
  }

  payerLabel(utility: Utility): string {
    return [costStatus(utility.cost_info).label, this.payerName(utility)].filter(Boolean).join(' · ');
  }

  // Manutenzione: stato calcolato + fornitore o parti.
  maintenanceName(utility: Utility): string {
    const info = utility.maintenance_info;
    return [...(info?.contracts ?? []).map(c => c.name), ...(info?.parties ?? []).map(p => p.name)]
      .filter(Boolean).join(', ');
  }

  maintenanceLabel(utility: Utility): string {
    return [maintenanceStatus(utility.maintenance_info).label, this.maintenanceName(utility)].filter(Boolean).join(' · ');
  }

  // CRITICO: AbstractDataTableComponent.ngAfterViewInit() (frontend/src/app/core/components/
  // abstract-data-table.component.ts, righe 62-65) collega sort e paginator al dataSource:
  //   ngAfterViewInit() {
  //     if (this.sort) this.dataSource.sort = this.sort;
  //     if (this.paginator) this.dataSource.paginator = this.paginator;
  //   }
  // Il vecchio componente PrimeNG sovrascriveva ngAfterViewInit() SENZA "override" e SENZA
  // chiamare super.ngAfterViewInit() (faceva solo this.screen.updateMinHeight()). Se questo
  // pattern venisse riprodotto tale e quale qui, il codice compilerebbe ma sort/paginator
  // resterebbero scollegati dal dataSource: click su un header colonna non ordinerebbe nulla,
  // il paginatore non cambierebbe pagina — nessun errore visibile, solo funzionalità silenziosamente
  // rotta. super.ngAfterViewInit() va chiamato per PRIMO.
  override ngAfterViewInit(): void {
    super.ngAfterViewInit();
    this.screen.updateMinHeight();
  }

  // Colonna "Fabbricato Associato": un'utenza può servire più immobili.
  assetNames(utility: Utility): string {
    return (utility.assets ?? []).map(a => a.asset_name).join(', ');
  }

  // Quantità: formato unico dell'app (core/helpers/number-format.ts).
  quantity(value: number | string | null | undefined, decimals = 0): string {
    return formatNumber(value, 0, decimals);
  }

  // Tipologia ARERA + categoria d'uso del gas (C1–C5, T1, T2).
  areraText(utility: Utility): string {
    const gas = utility.gas_use_category ? GAS_USE_CATEGORY_LABEL[utility.gas_use_category] : '';
    return [areraLabel(utility.arera_category), gas].filter(Boolean).join(' · ');
  }

  // Connettività: tecnologia + velocità in download.
  internetText(utility: Utility): string {
    const tech = utility.internet_technology ? INTERNET_TECHNOLOGY_LABEL[utility.internet_technology] : '';
    const speed = utility.download_mbps != null ? `${formatNumber(utility.download_mbps)} Mbit/s` : '';
    return [tech, speed].filter(Boolean).join(' · ');
  }

  plantNames(utility: Utility): string {
    return (utility.plants ?? []).map(p => p.name || p.code).join(', ');
  }

  getPartiesNames(utility: Utility): string {
    return [...new Set((utility.assets ?? [])
      .flatMap(a => a.utilizerGrants ?? [])
      .flatMap(g => (g.parties ?? []).map(partyName))
      .filter(n => !!n))]
      .join(', ');
  }

  // Colori degli stati: tutti da core/helpers/entity-status.ts.
  readonly deletedTag = deletedStatus('Eliminata');
  readonly meterRemovedTag = METER_REMOVED_STATUS;
  readonly disconnectableTag = disconnectableStatus;

  // Tipo utenza: colore del tipo (--type-*), non un tono di stato.
  // Cessata = chip del tipo spento e barrato (volturata no: lo dice «A carico di»).
  isCeased(item: Utility): boolean {
    return item.supply_active === false && !isTransferredUtility(item);
  }

  protected override sheetRoute(): string {
    return '/utilities';
  }

  getLabel(status: ExpireState | null | undefined): string {
    return expiryStatus(status)?.label ?? '';
  }

  navigateToAsset(assetId: number | null | undefined): void {
    if (!assetId) return;
    this.navigator.openAsset(assetId).subscribe(saved => {
      if (saved) this.changed.emit();
    });
  }

  protected override exportCellValue(utility: Utility, field: string): string {
    switch (field) {
      case 'supplier':
        return utility.next_supplier
          ? `${partyName(utility.supplier)} (dal ${ExportHelper.formatDate(utility.next_supply_start_date)}: ${partyName(utility.next_supplier)}${utility.next_contract_draft ? ' (bozza)' : ''})`
          : partyName(utility.supplier);
      case 'supply_active':
        return isTransferredUtility(utility) ? 'Volturata' : ExportHelper.boolData(utility.supply_active);
      case 'water_concession':
        return ExportHelper.formatDate(utility.water_concession);
      case 'supply_start_date':
        return ExportHelper.formatDate(utility.supply_start_date);
      case 'supply_expiry_date':
        return ExportHelper.formatDate(utility.supply_expiry_date);
      case 'management_expiry_date':
        return ExportHelper.formatDate(utility.management_expiry_date);
      case 'takeover_termination_date':
        return ExportHelper.formatDate(utility.takeover_termination_date);
      case 'security_deposit':
        return utility.security_deposit != null
          ? formatNumber(utility.security_deposit, 2)
          : '';
      case 'cost_info':
        return this.payerLabel(utility);
      case 'maintenance_info':
        return this.maintenanceLabel(utility);
      case 'budgetChapter.description':
        return utility.budgetChapter?.label ?? '';
      case 'asset.parties':
        return this.getPartiesNames(utility);
      case 'asset.asset_name':
        return this.assetNames(utility);
      case 'plants':
        return this.plantNames(utility);
      case 'arera_category':
        return this.areraText(utility);
      case 'internet_technology':
        return this.internetText(utility);
      case 'expiryStatus':
        return this.getLabel(utility.expiryStatus ?? null);
      default:
        return String(this.getNestedValue(utility, field) ?? '');
    }
  }

  override exportToCSV(): void {
    super.exportToCSV([...this.allColumns, ...this.exportOnlyColumns], 'utenze');
  }

  override itemInstance(): Utility {
    return Utility.create();
  }

  override editDialogComponent(): Type<unknown> {
    return UtilityEditDialogComponent;
  }

  protected override useSheet(): boolean {
    return true;
  }

  protected override entityLabel(): string {
    return 'Utenza';
  }

  override openDeleteDialog(entity: Utility): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Elimina Utenza',
        message: `Sei sicuro di voler eliminare l'Utenza ${entity.utility_id}?`,
        confirmLabel: 'Elimina',
        danger: true
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onDelete.emit(entity);
    });
  }

  override restoreItem(entity: Utility): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Ripristina Utenza',
        message: `Riattiva Utenza ${entity.utility_id}?`,
        confirmLabel: 'Ripristina'
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onRestore.emit(entity);
    });
  }
}
