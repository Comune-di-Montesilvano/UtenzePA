import {AccountingStateService} from '../../core/services/accounting-state.service';
import {ContractKind, noCigLabel} from '../contracts/contract-kind';
import {ChangeDetectionStrategy, Component, inject, OnInit, QueryList, ViewChild, ViewChildren} from '@angular/core';
import {AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators} from '@angular/forms';
import {MAT_DIALOG_DATA, MatDialogModule, MatDialogRef} from '@angular/material/dialog';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatInputModule} from '@angular/material/input';
import {MatSelectModule} from '@angular/material/select';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatDatepickerModule} from '@angular/material/datepicker';
import {MatTab, MatTabGroup, MatTabsModule} from '@angular/material/tabs';
import {MatRadioModule} from '@angular/material/radio';
import {plainToInstance} from 'class-transformer';
import {EditDialogData} from '../../core/components/abstract-data-table.component';
import {FilterableSelectComponent} from '../../core/components/filterable-select.component';
import {AuthService} from '../../services/auth.service';
import {Utility} from './entity/utility.entity';
import {UtilityType} from '../utility-types/entity/utility-type.entity';
import {HardType, HardTypeColor, HardTypeMatIcon} from '../utility-types/enum/hard-type.enum';
import {Phase} from './enum/phase.enum';
import {Asset} from '../assets/entity/asset.entity';
import {areraOptionsFor, DISCONNECTABLE_OPTIONS, GAS_USE_OPTIONS} from './arera-category';
import {INTERNET_TECHNOLOGY_OPTIONS} from './internet-technology';
import {METER_CLASS_OPTIONS, METER_READING_MODE_OPTIONS} from './meter-info';
import {TOption} from '../../core/types/option.interface';
import {AssetService} from '../assets/asset.service';
import {BudgetChaptersService} from '../budget-chapters/budget-chapters.service';
import {UtilityTypesService} from '../utility-types/utility-types.service';
import {LocationMapComponent} from '../../core/components/location-map.component';
import {PhotoGalleryComponent} from '../../core/components/photo-gallery.component';
import {EntityHistoryComponent} from '../../core/components/entity-history.component';
import {ContractsService} from '../contracts/contract.service';
import {Contract} from '../contracts/entity/contract.entity';
import {UtilityConsumptionsTabComponent} from './consumptions/utility-consumptions-tab.component';
import {PlantService} from '../plants/plant.service';
import {Plant, PLANT_TYPE_ICON, PLANT_TYPE_LABEL, PlantStatus, PlantType} from '../plants/plant.model';
import {BudgetChapter} from '../budget-chapters/entity/budget-chapter.entity';
import {compactQty, CONSUMPTION_UNIT_BY_HARD_TYPE, ConsumptionSummary, formatQty} from './consumptions/consumption.model';
import {EntitySheetComponent} from '../../core/components/entity-sheet/entity-sheet.component';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import {TabLabelComponent} from '../../core/components/entity-sheet/tab-label.component';
import {PreviewCardComponent, PreviewItem} from '../../core/components/entity-sheet/preview-card.component';
import {LinkedColumn, LinkedTableComponent, RowIcon} from '../../core/components/entity-sheet/linked-table.component';
import {assetStatus, costStatus, isInChargeUtility, isTransferredUtility, maintenanceStatus, plantStatus, sortSupplyContracts, StatusInfo, supplyContractStatus, utilityFlags, utilityStatus} from '../../core/helpers/entity-status';
import type {Tone} from '../../core/helpers/entity-status';
import {dateIt, hasAnyValue, hasInvalid, isEditorRole, lastModifiedLabel, selectTab, SHEET_REFRESH, SheetRefresh, sinceDays} from '../../core/components/entity-sheet/sheet-utils';
import {EntityNavigatorService, nameFrom} from '../../core/services/entity-navigator.service';
import {UtilityService} from './utility.service';
import {partyName} from '../../core/helpers/party-name.helper';
import {UtilityInvoicesTabComponent} from './utility-invoices-tab.component';
import {UtilitySupplyTabComponent} from './supply/utility-supply-tab.component';
import {SUPPLY_EVENT_LABEL} from './supply/supply.model';
import {toIsoDate} from '../../core/helpers/date.helper';
import type {CostInfo} from './entity/utility.interface';
import {CommitmentService} from '../commitments/commitment.service';
import {forkJoin} from 'rxjs';
import {ChapterInfo, chapterOriginText, paidElsewhereText} from './chapter-info';


// Un'utenza serve almeno un immobile o un impianto (stessa regola del backend).
function atLeastOneLink(group: AbstractControl): ValidationErrors | null {
  const assets = (group.get('asset_ids')?.value ?? []) as unknown[];
  const plants = (group.get('plant_ids')?.value ?? []) as unknown[];
  return assets.length + plants.length > 0 ? null : {noLink: true};
}

// Riga impianto: dall'elenco completo, o dai dati parziali dell'utenza
// finché l'elenco non è caricato.
interface PlantRow {
  id: number;
  code: string;
  name: string;
  type: PlantType;
  status?: PlantStatus;
}


@Component({
  selector: 'app-utility-edit-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule,
    MatButtonModule, MatIconModule, MatTooltipModule, MatDatepickerModule, MatTabsModule, MatRadioModule,
    FilterableSelectComponent, LocationMapComponent, PhotoGalleryComponent, EntityHistoryComponent,
    UtilityConsumptionsTabComponent, EntitySheetComponent, StatusBadgeComponent, TabLabelComponent,
    PreviewCardComponent, LinkedTableComponent, UtilityInvoicesTabComponent, UtilitySupplyTabComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './utility-edit-dialog.component.html'
})
export class UtilityEditDialogComponent implements OnInit {
  // Import della contabilità acceso: impegni e capitoli solo dalla contabilità.
  accountingActive = false;
  private accountingSub = inject(AccountingStateService).active$.subscribe(a => (this.accountingActive = a));
  private fb = inject(FormBuilder);
  private dialogRef = inject(MatDialogRef<UtilityEditDialogComponent, Utility | SheetRefresh | undefined>);
  private authService = inject(AuthService);
  private assetsService = inject(AssetService);
  private plantService = inject(PlantService);
  private budgetChapterService = inject(BudgetChaptersService);
  private commitmentService = inject(CommitmentService);
  private utilityTypeService = inject(UtilityTypesService);
  private contractsService = inject(ContractsService);
  private navigator = inject(EntityNavigatorService);
  private utilityService = inject(UtilityService);
  protected data = inject<EditDialogData<Utility>>(MAT_DIALOG_DATA);

  @ViewChild(MatTabGroup) tabGroup?: MatTabGroup;
  @ViewChildren(MatTab) tabList?: QueryList<MatTab>;

  isNew = this.data.mode === 'create';
  readonly canEdit = isEditorRole(this.authService.getCurrentUser()?.role);
  lastModified = lastModifiedLabel(this.data.item.update_date, this.data.item.updated_by);
  readonly formatQty = formatQty;
  readonly HardType = HardType;

  utilityTypeOptions: UtilityType[] = [];
  assetOptions: Asset[] = [];
  assetSelectOptions: TOption[] = [];
  private allPlants: PlantRow[] = [];
  // Impianti con coordinate e immobili collegati, per "Senza posizione".
  private plantsById = new Map<number, Plant>();
  plantSelectOptions: TOption[] = [];
  budgetChapterOptions: TOption[] = [];
  utilityTypeSelectOptions: TOption[] = [];
  private budgetChapters: BudgetChapter[] = [];
  // Capitoli impegnati sui contratti aperti dell'utenza: in cima al select.
  private committedChapterIds = new Set<number>();

  booleanOptions: TOption[] = [
    {label: 'Sì', value: true},
    {label: 'No', value: false}
  ];

  phaseTypeOptions: TOption[] = [
    {label: 'Monofase', value: Phase.SINGLE_PHASE},
    {label: 'Trifase', value: Phase.THREE_PHASE},
    {label: 'N/A', value: Phase.NOT_APPLICABLE}
  ];

  // Dall'utilityType già presente sull'item (edit) o null (create).
  selectedHardType: HardType | null = this.data.item.utilityType?.hard_type ?? null;
  readonly disconnectableOptions = DISCONNECTABLE_OPTIONS;
  // Sì / No / Non noto (modem incluso, IP statico).
  readonly yesNoUnknownOptions = DISCONNECTABLE_OPTIONS;
  readonly internetTechnologyOptions = INTERNET_TECHNOLOGY_OPTIONS;
  readonly gasUseOptions = GAS_USE_OPTIONS;
  readonly meterClassOptions = METER_CLASS_OPTIONS;
  readonly meterReadingModeOptions = METER_READING_MODE_OPTIONS;
  readonly hardTypeGas = HardType.GAS;
  areraOptions = areraOptionsFor(this.selectedHardType);

  get showLightFields(): boolean { return this.selectedHardType === HardType.LIGHT; }
  get showGasFields(): boolean { return this.selectedHardType === HardType.GAS; }
  // Internet: niente contatore, consumi, disalimentabilità né deposito cauzionale.
  get isMetered(): boolean { return this.selectedHardType !== HardType.INTERNET; }
  get showInternetFields(): boolean { return this.selectedHardType === HardType.INTERNET; }

  get isWater(): boolean { return this.selectedHardType === HardType.WATER; }

  // Se la relazione non è popolata (FK orfana o non caricata), il campo FK
  // parte null invece di mostrare un id non risolvibile nella select.
  private resolveOnRelation<K extends keyof Utility>(relation: keyof Utility, prop: K, data?: Partial<Utility>): Utility[K] | null {
    return (data as any)?.[relation] != null ? ((data as any)?.[prop] ?? null) : null;
  }

  // Data 'YYYY-MM-DD' letta come giorno locale (come plant-edit-dialog):
  // new Date('YYYY-MM-DD') è mezzanotte UTC e, rimandata al backend
  // (NormalizeDate +1 giorno), sposterebbe la data in avanti a ogni Salva.
  private toDate(v: unknown): Date | null {
    if (!v) return null;
    if (v instanceof Date) return v;
    const [y, m, d] = String(v).slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  form = this.fb.group({
    // Gli id precompilati (nuova utenza da contratto immobiliare o impianto)
    // valgono anche senza le relazioni caricate.
    asset_ids: [this.data.item.asset_ids ?? (this.data.item.assets ?? []).map(a => a.id)],
    plant_ids: [this.data.item.plant_ids ?? (this.data.item.plants ?? []).map(p => p.id)],
    // Facoltativo: senza capitolo l'utenza va tra le segnalazioni, salvo contratto a titolo gratuito.
    budget_chapter_code_fk: [this.resolveOnRelation('budgetChapter', 'budget_chapter_code_fk', this.data.item) ?? null],
    internet_technology: [this.data.item.internet_technology ?? null],
    download_mbps: [this.data.item.download_mbps ?? null as number | null],
    upload_mbps: [this.data.item.upload_mbps ?? null as number | null],
    guaranteed_mbps: [this.data.item.guaranteed_mbps ?? null as number | null],
    modem_included: [this.data.item.modem_included ?? null],
    static_ip: [this.data.item.static_ip ?? null],
    arera_category: [this.data.item.arera_category ?? null],
    gas_use_category: [this.data.item.gas_use_category ?? null],
    meter_class: [this.data.item.meter_class ?? null],
    meter_reading_mode: [this.data.item.meter_reading_mode ?? null],
    disconnectable: [this.data.item.disconnectable ?? null],
    estimated_annual_consumption: [this.data.item.estimated_annual_consumption ?? 0, Validators.required],
    latitude: [this.data.item.latitude ?? ''],
    longitude: [this.data.item.longitude ?? ''],
    meter_number: [this.data.item.meter_number ?? ''],
    meter_removed: [this.data.item.meter_removed ?? null],
    notes: [this.data.item.notes ?? ''],
    phase_type_electric: [this.data.item.phase_type_electric ?? null],
    power_kw_electric: [this.data.item.power_kw_electric ?? null],
    security_deposit: [this.data.item.security_deposit ?? null as number | null],
    reported_consumption_year: [this.data.item.reported_consumption_year ?? 0, Validators.required],
    supplier_address: [this.data.item.supplier_address ?? ''],
    utility_code: [this.data.item.utility_code ?? ''],
    utility_id: [{value: this.data.item.utility_id ?? '', disabled: !this.isNew}, Validators.required],
    utility_type_id_fk: [this.data.item.utility_type_id_fk ?? null, Validators.required],
    voltage_kw_electric: [this.data.item.voltage_kw_electric ?? ''],
    supplier_plant_code: [this.data.item.supplier_plant_code ?? ''],
    water_concession: [this.toDate(this.data.item.water_concession)],
    wbs_gas_element: [this.data.item.wbs_gas_element ?? ''],
  }, {validators: [atLeastOneLink]});

  // Solo in creazione: riga di partenza dello storico (inviata come initial_supply).
  supplyForm = this.fb.group({
    active: [true],
    effective_on: [null as Date | null],
    requested_on: [null as Date | null],
  });
  readonly today = new Date();

  // Collegamenti: campi cache aggiornati da refreshLinks().
  contracts: Contract[] = sortSupplyContracts(this.data.item.contratti ?? []);
  // Per le fatture del contratto nel tab Fatture (campo, non getter: input del tab).
  contractIds: number[] = this.contracts.map(c => c.id);
  assetRows: Asset[] = [];
  // Dal tab Fatture appena caricato (il tab parte già all'apertura della scheda).
  invoiceCount: number | null = null;
  plantRows: PlantRow[] = [];
  assetPreview: PreviewItem[] = [];
  plantPreview: PreviewItem[] = [];
  contractPreview: PreviewItem[] = [];

  readonly assetColumns: LinkedColumn<Asset>[] = [
    {label: 'Nome', value: a => a.asset_name ?? ''},
    {label: 'Indirizzo', value: a => [a.toponym, a.address, a.civic_number].filter(Boolean).join(' ')},
  ];
  readonly assetStatusOf = (a: Asset): StatusInfo => assetStatus(a.status);

  readonly plantColumns: LinkedColumn<PlantRow>[] = [
    {label: 'Codice', value: p => p.code},
    {label: 'Nome', value: p => p.name},
    {label: 'Tipo', value: p => PLANT_TYPE_LABEL[p.type]},
  ];
  readonly plantIconOf = (p: PlantRow): RowIcon => ({icon: PLANT_TYPE_ICON[p.type], color: 'var(--entity-plant)'});
  readonly plantStatusOf = (p: PlantRow): StatusInfo | null => (p.status ? plantStatus(p.status) : null);

  readonly contractColumns: LinkedColumn<Contract>[] = [
    {label: 'CIG', value: c => c.cig_contract || (noCigLabel(c.contract_kind) ?? '—')},
    {label: 'Fornitore', value: c => partyName(c.supplier)},
    {label: 'Decorrenza', value: c => dateIt(c.supply_start_date)},
    {label: 'Scadenza', value: c => dateIt(c.supply_expiry_date)},
  ];
  readonly contractStatusOf = (c: Contract): StatusInfo => supplyContractStatus(c);

  // Valori dei controlli all'apertura (o dopo l'ultimo riallineamento): un
  // controllo si riallinea al server solo se nessuno l'ha cambiato, né
  // l'utente né il codice (posizione dalla mappa, reset al cambio tipo...).
  private snapshot = new Map<string, unknown>();
  // Storico cambiato dal tab: anche chiudendo senza salvare l'elenco si ricarica.
  private supplyChanged = false;

  constructor() {
    if (!this.canEdit) {
      this.form.disable();
    }
    this.takeSnapshot();
  }

  private takeSnapshot(): void {
    for (const [name, control] of Object.entries(this.form.controls)) this.snapshot.set(name, control.value);
  }

  chapterInfo: ChapterInfo | null = null;
  chapterOrigin = '';
  paidElsewhere: string[] = [];

  ngOnInit(): void {
    this.loadChapterInfo();
    this.refreshLinks();
    this.loadPlants();
    this.loadAssets();
    this.loadBudgetChapters();
    this.loadCommittedChapters();
    this.loadUtilityTypes();
    if (this.canEdit) {
      this.form.controls.utility_type_id_fk.valueChanges.subscribe(id => this.onUtilityTypeChange(id));
    }
  }

  // Capitolo ricavato dalla destinazione: in sola lettura, con la spiegazione.
  private loadChapterInfo(): void {
    if (this.isNew || !this.data.item?.id) return;
    this.utilityService.getChapterInfo(this.data.item.id).subscribe({
      next: info => {
        this.chapterInfo = info;
        this.chapterOrigin = chapterOriginText(info);
        this.paidElsewhere = info.paid_elsewhere.map(paidElsewhereText);
        const control = this.form.controls.budget_chapter_code_fk;
        if (info.source === 'DERIVED') control.disable({emitEvent: false});
        else if (this.canEdit) control.enable({emitEvent: false});
      },
      error: () => (this.chapterInfo = null),
    });
  }

  private loadBudgetChapters(): void {
    this.budgetChapterService.search({deleted: false}).subscribe({
      next: data => {
        this.budgetChapters = data;
        this.buildBudgetChapterOptions();
      },
      error: err => console.error('Errore nel caricamento dei Capitoli di Spesa:', err)
    });
  }

  private loadUtilityTypes(after?: () => void): void {
    this.utilityTypeService.search().subscribe({
      next: data => {
        this.utilityTypeOptions = data;
        this.utilityTypeSelectOptions = data
          .map(t => ({label: t.name, value: t.id, sublabel: t.description || undefined}))
          .sort((a, b) => a.label.localeCompare(b.label));
        after?.();
      },
      error: err => console.error('Errore nel caricamento dei Tipi Utenza:', err)
    });
  }

  newUtilityType(text: string): void {
    this.navigator.createUtilityType({name: nameFrom(text)}).subscribe(t => {
      if (!t) return;
      this.loadUtilityTypes(() => this.form.controls.utility_type_id_fk.setValue(t.id));
      this.form.controls.utility_type_id_fk.markAsDirty();
    });
  }

  newChapter(): void {
    this.navigator.createBudgetChapter().subscribe(c => {
      if (!c) return;
      this.form.controls.budget_chapter_code_fk.setValue(c.id);
      this.form.controls.budget_chapter_code_fk.markAsDirty();
      this.loadBudgetChapters();
    });
  }

  newAsset(): void {
    this.navigator.createAsset().subscribe(a => {
      if (!a) return;
      this.loadAssets();
      this.addAsset(a.id);
    });
  }

  newPlant(): void {
    this.navigator.createPlant(null).subscribe(p => {
      if (!p) return;
      this.loadPlants();
      this.addPlant(p.id);
    });
  }

  // Fornitura di un contratto a titolo gratuito aperto: capitolo non necessario.
  get freeOfCharge(): boolean {
    return this.contracts.some(c => !c.closed && !c.draft && c.contract_kind === ContractKind.FREE);
  }

  // Contratto aperto dell'utenza, solo se uno: precompila la nuova fattura.
  currentContractId(): number | null {
    const open = this.contracts.filter(c => !c.closed && !c.draft);
    return open.length === 1 ? open[0].id : null;
  }

  private loadAssets(): void {
    this.assetsService.search({deleted: false}).subscribe({
      next: data => {
        this.assetOptions = data.sort((a, b) => (a.asset_name ?? '').localeCompare(b.asset_name ?? ''));
        this.assetSelectOptions = this.assetOptions.map(a => ({label: a.asset_name ?? '', value: a.id}));
        this.refreshLinks();
      },
      error: err => console.error('Errore nel caricamento dei Fabbricati:', err)
    });
  }

  private loadPlants(): void {
    this.plantService.list().subscribe({
      next: plants => {
        this.allPlants = plants.map(p => ({id: p.id, code: p.code, name: p.name, type: p.type, status: p.status}));
        this.plantsById = new Map(plants.map(p => [p.id, p]));
        this.plantSelectOptions = plants.map(p => ({
          label: `${p.code} — ${p.name}`,
          value: p.id,
          sublabel: PLANT_TYPE_LABEL[p.type],
          searchText: `${p.code} ${p.name} ${PLANT_TYPE_LABEL[p.type]}`,
        }));
        this.refreshLinks();
      },
      error: err => console.error('Errore caricamento impianti:', err),
    });
  }

  refreshLinks(): void {
    const assetIds = (this.form.controls.asset_ids.value ?? []) as number[];
    this.assetRows = assetIds
      .map(id => this.assetOptions.find(a => a.id === id) ?? this.data.item.assets?.find(a => a.id === id))
      .filter((a): a is Asset => !!a);
    const plantIds = (this.form.controls.plant_ids.value ?? []) as number[];
    this.plantRows = plantIds
      .map(id => this.allPlants.find(p => p.id === id) ?? this.data.item.plants?.find(p => p.id === id))
      .filter((p): p is PlantRow => !!p);
    this.assetPreview = this.assetRows.map(a => ({
      id: a.id, label: a.asset_name ?? `#${a.id}`, sublabel: a.address ?? undefined,
      icon: 'apartment', color: 'var(--entity-asset)', status: assetStatus(a.status),
    }));
    this.plantPreview = this.plantRows.map(p => ({
      id: p.id, label: `${p.code} — ${p.name}`, sublabel: PLANT_TYPE_LABEL[p.type],
      icon: PLANT_TYPE_ICON[p.type], color: 'var(--entity-plant)', status: p.status ? plantStatus(p.status) : null,
    }));
    this.contractPreview = this.contracts
      .filter(c => supplyContractStatus(c).tone === 'ok')
      .map(c => ({
        id: c.id, label: c.cig_contract || 'CIG non specificato', sublabel: partyName(c.supplier) || undefined,
        icon: 'description', color: 'var(--entity-supply-contract)', status: supplyContractStatus(c),
      }));
  }

  // Header
  headerIcon(): string {
    return this.selectedHardType ? HardTypeMatIcon[this.selectedHardType] : 'electric_meter';
  }

  headerColor(): string {
    return this.selectedHardType ? HardTypeColor[this.selectedHardType] : 'var(--entity-utility)';
  }

  titleText(): string {
    return this.isNew ? 'Nuova utenza' : (this.form.controls.utility_id.value || 'Utenza');
  }

  subtitleText(): string {
    const type = this.utilityTypeOptions.find(t => t.id === this.form.controls.utility_type_id_fk.value)?.name;
    return [type, this.form.controls.supplier_address.value].filter(Boolean).join(' · ');
  }

  statusInfo(): StatusInfo {
    // In creazione: dalla sezione «Fornitura» (Già attiva sì/no).
    return utilityStatus(this.isNew ? this.supplyForm.controls.active.value : this.data.item);
  }

  flags(): StatusInfo[] {
    const meterRemoved = this.isMetered && this.form.controls.meter_removed.value;
    // Come l'anomalia: solo le utenze in carico al Comune (non le volturate).
    const withoutPosition = isInChargeUtility(this.data.item) && this.hasPosition() === false;
    return utilityFlags(meterRemoved, withoutPosition);
  }

  // Stessa regola dell'anomalia "senza posizione" (backend): coordinate
  // proprie, di un immobile o di un impianto (proprie o del suo immobile).
  // null finché gli elenchi non sono caricati.
  private hasPosition(): boolean | null {
    const isSet = (v: string | null | undefined) => v != null && String(v).trim() !== '';
    const located = (x: {latitude?: string | null; longitude?: string | null; geocoded_latitude?: string | null; geocoded_longitude?: string | null} | undefined) =>
      !!x && ((isSet(x.latitude) && isSet(x.longitude)) || (isSet(x.geocoded_latitude) && isSet(x.geocoded_longitude)));
    const f = this.form.controls;
    if (isSet(f.latitude.value) && isSet(f.longitude.value)) return true;
    if (this.assetRows.some(a => located(a))) return true;
    const plantIds = (f.plant_ids.value ?? []) as number[];
    if (plantIds.length && !this.plantsById.size) return null;
    if (plantIds.length && !this.assetOptions.length) return null;
    return plantIds.some(id => {
      const p = this.plantsById.get(id);
      return located(p) || !!p?.assets.some(a => located(this.assetOptions.find(o => o.id === a.id)));
    });
  }

  invalid(...names: string[]): boolean {
    return hasInvalid(this.form, ...names);
  }

  filled(...names: string[]): boolean {
    return hasAnyValue(this.form, ...names);
  }

  linkError(): boolean {
    const c = this.form.controls;
    return this.form.hasError('noLink') && (c.asset_ids.touched || c.plant_ids.touched);
  }

  hasCurrentContract(): boolean {
    return this.contractPreview.length > 0;
  }

  goTo(label: string): void {
    selectTab(this.tabGroup, this.tabList, label);
  }

  // Collegamenti (form control → salvati con "Salva")
  private setIds(control: 'asset_ids' | 'plant_ids', ids: number[]): void {
    const c = this.form.controls[control];
    c.setValue(ids);
    c.markAsDirty();
    c.markAsTouched();
    this.refreshLinks();
  }

  addAsset(id: number): void {
    this.setIds('asset_ids', [...((this.form.controls.asset_ids.value ?? []) as number[]), id]);
  }

  unlinkAsset(id: number): void {
    this.setIds('asset_ids', ((this.form.controls.asset_ids.value ?? []) as number[]).filter(x => x !== id));
  }

  addPlant(id: number): void {
    this.setIds('plant_ids', [...((this.form.controls.plant_ids.value ?? []) as number[]), id]);
  }

  unlinkPlant(id: number): void {
    this.setIds('plant_ids', ((this.form.controls.plant_ids.value ?? []) as number[]).filter(x => x !== id));
  }

  openAsset(id: number): void {
    // Riallineamento anche senza salvataggio qui: più in alto nella pila
    // qualcosa può essere stato salvato.
    this.navigator.openAsset(id).subscribe(saved => {
      if (saved) this.loadAssets();
      this.resyncPlantLinks();
    });
  }

  // L'impianto salva da sé anche i suoi collegamenti alle utenze: dopo il
  // salvataggio riallinea plant_ids, altrimenti "Salva" qui sovrascriverebbe
  // la modifica fatta nella scheda impianto.
  openPlant(id: number): void {
    this.navigator.openPlant(id).subscribe(saved => {
      if (saved) this.loadPlants();
      this.resyncPlantLinks();
    });
  }

  // Catene di schede (utenza → impianto → utenza…): una scheda più in alto può
  // aver cambiato i legami di questa utenza con gli impianti. Si rileggono tutti
  // dal server; le modifiche fatte qui e non salvate vincono.
  private resyncPlantLinks(): void {
    if (this.isNew) return;
    this.utilityService.getById(this.data.item.id).subscribe({
      next: u => {
        const server = new Set((u.plants ?? []).map(p => p.id));
        for (const pid of new Set([...this.savedPlantIds, ...server])) this.syncPlantLink(pid, server.has(pid));
      },
      error: err => console.error('Errore nel riallineamento degli impianti:', err),
    });
  }

  // Impianti come letti dal server: distinguono un collegamento aggiunto/tolto
  // qui e non ancora salvato da uno cambiato nella scheda impianto.
  private savedPlantIds = new Set((this.data.item.plants ?? []).map(p => p.id));

  private syncPlantLink(plantId: number, linked: boolean): void {
    const ids = (this.form.controls.plant_ids.value ?? []) as number[];
    const has = ids.includes(plantId);
    const toggledHere = has !== this.savedPlantIds.has(plantId);
    if (linked) this.savedPlantIds.add(plantId);
    else this.savedPlantIds.delete(plantId);
    // Modifica fatta qui e non ancora salvata: vince quella.
    if (toggledHere || linked === has) return;
    this.form.controls.plant_ids.setValue(linked ? [...ids, plantId] : ids.filter(x => x !== plantId));
    this.refreshLinks();
  }

  openContract(id: number): void {
    this.navigator.openSupplyContract(id).subscribe(saved => {
      if (saved) this.reloadContracts();
      this.resyncPlantLinks();
    });
  }

  newContract(): void {
    this.navigator.createSupplyContract([this.data.item.id]).subscribe(saved => {
      if (saved) this.reloadContracts();
    });
  }

  private reloadContracts(): void {
    this.contractsService.search({utility_id: this.data.item.id} as never).subscribe(contracts => {
      this.contracts = sortSupplyContracts(contracts);
      this.contractIds = this.contracts.map(c => c.id);
      this.data.item.contratti = contracts;
      this.refreshLinks();
      this.loadCommittedChapters();
    });
  }

  // Campo vuoto (es. testo digitato senza scegliere): nessun reset, altrimenti
  // un tasto premuto per sbaglio azzererebbe tipologia ARERA e categoria gas.
  private onUtilityTypeChange(id: number | null): void {
    if (id == null) return;
    const selected = this.utilityTypeOptions.find(t => t.id === id) ?? null;
    this.selectedHardType = selected?.hard_type ?? null;
    this.areraOptions = areraOptionsFor(this.selectedHardType);
    // Tipologia non più ammessa per il nuovo tipo: si svuota (il backend
    // rifiuterebbe il salvataggio).
    const current = this.form.controls.arera_category.value;
    if (current && !this.areraOptions.some(o => o.value === current)) {
      this.form.controls.arera_category.setValue(null);
    }
    // Categoria d'uso e classe del contatore esistono solo per il gas.
    if (this.selectedHardType !== HardType.GAS) {
      this.form.patchValue({gas_use_category: null, meter_class: null});
    }
    // Internet non ha contatore.
    if (this.selectedHardType === HardType.INTERNET) {
      this.form.controls.meter_reading_mode.setValue(null);
    }
    // I dati della linea esistono solo per la connettività.
    if (this.selectedHardType !== HardType.INTERNET) {
      this.form.patchValue({
        internet_technology: null, download_mbps: null, upload_mbps: null,
        guaranteed_mbps: null, modem_included: null, static_ip: null,
      });
    }
    // Il codice impianto del fornitore esiste solo per le utenze elettriche.
    if (this.selectedHardType !== HardType.LIGHT) {
      this.form.controls.supplier_plant_code.setValue('');
    }
    this.buildBudgetChapterOptions();
  }

  private loadCommittedChapters(): void {
    const open = this.contracts.filter(c => !c.closed && !c.draft);
    if (!open.length) return;
    forkJoin(open.map(c => this.commitmentService.byContract(c.id))).subscribe({
      next: lists => {
        this.committedChapterIds = new Set(lists.flat().map(c => c.budget_chapter_id_fk));
        this.buildBudgetChapterOptions();
      },
      error: err => console.error('Errore nel caricamento degli impegni:', err)
    });
  }

  private buildBudgetChapterOptions(): void {
    // Prima i capitoli del tipo dell'utenza, poi quelli senza tipi (validi per
    // tutti, es. SPRAR), poi gli altri; dentro ogni gruppo in ordine di
    // capitolo/articolo. Solo ordinamento, nessun blocco.
    const typeId = this.form.controls.utility_type_id_fk.value;
    const tier = (c: BudgetChapter) =>
      typeId == null ? 0 : c.utilityTypes?.some(t => t.id === typeId) ? 0 : !c.utilityTypes?.length ? 1 : 2;
    const compatible = (c: BudgetChapter) => tier(c) < 2;
    const label = (c: BudgetChapter) => `${c.chapter_code}/${c.article ?? 0} — ${c.description ?? ''}`.trim();
    const committed = (c: BudgetChapter) => this.committedChapterIds.has(c.id);
    this.budgetChapterOptions = [...this.budgetChapters]
      .sort((a, b) =>
        tier(a) - tier(b) ||
        a.chapter_code.localeCompare(b.chapter_code, 'it', {numeric: true}) ||
        Number(a.article ?? 0) - Number(b.article ?? 0))
      .map(c => {
        const parts = [
          committed(c) ? 'impegnato sui contratti dell’utenza' : null,
          c.pdc ? `PDC ${c.pdc}` : null,
          c.utilityTypesLabel,
          compatible(c) ? null : 'tipo diverso dall’utenza',
        ].filter(Boolean);
        return {
          label: label(c),
          value: c.id,
          icon: committed(c) ? 'verified' : undefined,
          sublabel: parts.join(' · '),
          searchText: `${label(c)} ${c.pdc ?? ''}`,
        };
      });
  }

  // Consumo effettivo degli ultimi 12 mesi, in forma compatta, sull'etichetta del
  // tab Consumi; nessun badge senza giorni coperti (o per le utenze Internet).
  consumptionBadge(): string | null {
    const item = this.data.item;
    if (this.isNew || !this.isMetered || !item.actual_consumption_coverage_days) return null;
    return compactQty(Number(item.actual_consumption ?? 0), this.consumptionUnit);
  }

  get consumptionUnit(): string | null {
    return this.selectedHardType ? CONSUMPTION_UNIT_BY_HARD_TYPE[this.selectedHardType] : null;
  }

  estimateHint(): string {
    switch (this.data.item.estimated_consumption_source) {
      case 'MANUAL': {
        const setAt = this.data.item.estimated_consumption_set_at;
        if (!setAt) return 'Inserita manualmente';
        const until = new Date(setAt);
        until.setMonth(until.getMonth() + 12);
        return until > new Date()
          ? `Manuale, valida fino al ${until.toLocaleDateString('it-IT')}`
          : 'Manuale scaduta: verrà sostituita dallo storico consumi';
      }
      case 'HISTORY': return 'Calcolata dallo storico consumi';
      default: return 'Metti 0 per calcolarla dallo storico consumi';
    }
  }

  navigateToMaps(lat: string | null | undefined, lon: string | null | undefined): void {
    if (lat == null || lon == null) return;
    window.open(`https://www.google.com/maps/@${lat},${lon},15z?q=${lat},${lon}`, '_blank');
  }

  resolveMapCoordsFromForm(): { lat: string; lon: string } | null {
    const isValid = (v: string | null | undefined): v is string => v != null && v.trim() !== '';
    const lat = this.form.controls.latitude.value;
    const lon = this.form.controls.longitude.value;
    if (isValid(lat) && isValid(lon)) return {lat, lon};
    // Fallback all'immobile associato: prima il GPS reale, poi la posizione
    // geocodificata dall'indirizzo (caso comune: nessun GPS inserito a mano).
    const asset = this.primaryAsset();
    const assetLat = asset?.latitude ?? asset?.geocoded_latitude;
    const assetLon = asset?.longitude ?? asset?.geocoded_longitude;
    if (isValid(assetLat) && isValid(assetLon)) return {lat: assetLat, lon: assetLon};
    return null;
  }

  isMapCoordsFromAsset(): boolean {
    const isValid = (v: string | null | undefined): v is string => v != null && v.trim() !== '';
    const lat = this.form.controls.latitude.value;
    const lon = this.form.controls.longitude.value;
    if (isValid(lat) && isValid(lon)) return false;
    const asset = this.primaryAsset();
    const assetLat = asset?.latitude ?? asset?.geocoded_latitude;
    const assetLon = asset?.longitude ?? asset?.geocoded_longitude;
    return isValid(assetLat) && isValid(assetLon);
  }

  // Primo immobile selezionato che ha una posizione (GPS reale o geocodificata).
  private primaryAsset(): Asset | undefined {
    return this.assetRows.find(a => (a.latitude ?? a.geocoded_latitude) && (a.longitude ?? a.geocoded_longitude)) ?? this.assetRows[0];
  }

  // A carico di: stato calcolato dal backend sullo storico (si aggiorna dopo
  // Salva o dopo una modifica dal tab «Fornitura»).
  costInfo = this.data.item.cost_info;
  costStatusInfo = costStatus(this.data.item.cost_info);
  supplyText = this.supplyTextOf();
  supplyBadge = this.supplyBadgeOf();
  holderText = this.holderTextOf(this.costInfo);
  pendingText = this.pendingTextOf(this.costInfo);
  // Manutenzione: calcolata dal backend sui contratti salvati (si aggiorna dopo il Salva).
  maintenanceInfo = this.data.item.maintenance_info;
  maintenanceStatusInfo = maintenanceStatus(this.data.item.maintenance_info);

  // Volturata: né attiva né cessata per il Comune (decisione utente 2026-10-19).
  private supplyTextOf(): string {
    const item = this.data.item;
    if (isTransferredUtility(item)) {
      const name = item.cost_info?.holder?.name;
      const since = item.cost_info?.holder_since ?? item.transferred_on;
      return `Volturata${name ? ` a ${name}` : ''}${since ? ` dal ${dateIt(since)}` : ''}`;
    }
    if (item.supply_active) return 'Attiva';
    return item.ceased_on ? `Cessata il ${dateIt(item.ceased_on)}` : 'Non attiva';
  }

  // Badge del tab «Fornitura»: prima le cose da fare, poi lo stato.
  private supplyBadgeOf(): {text: string; tone: Tone} {
    const item = this.data.item;
    const status = item.cost_info?.status ?? item.cost_status;
    if (status === 'TO_DECIDE') return {text: 'Da decidere', tone: 'warn'};
    if (status === 'TO_TRANSFER') return {text: 'Da volturare', tone: 'warn'};
    if (status === 'TO_RECOVER') return {text: 'Da reintestare', tone: 'warn'};
    if (item.supply_pending?.type === 'ACTIVATION') return {text: 'In attivazione', tone: 'warn'};
    if (item.supply_pending?.type === 'CESSATION') return {text: 'In cessazione', tone: 'warn'};
    if (item.cost_info?.pending) return {text: 'In sospeso', tone: 'warn'};
    if (isTransferredUtility(item)) return {text: 'Volturata', tone: 'off'};
    return item.supply_active ? {text: 'Attiva', tone: 'ok'} : {text: 'Cessata', tone: 'off'};
  }

  // null se volturata: l'intestatario è già nel testo della fornitura.
  private holderTextOf(info: CostInfo | undefined): string | null {
    if (isTransferredUtility(this.data.item)) return null;
    if (!info?.holder) return 'Intestata al Comune';
    const since = info.holder_since ? ` dal ${dateIt(info.holder_since)}` : '';
    return `Intestata a ${info.holder.name}${since}`;
  }

  // Prima la pratica su «A carico di», poi attivazione/cessazione richiesta.
  private pendingTextOf(info: CostInfo | undefined): string | null {
    const p = info?.pending ?? this.data.item.supply_pending;
    if (!p) return null;
    const label = p.type === 'DECISION' ? 'Decisione sul contratto immobiliare' : SUPPLY_EVENT_LABEL[p.type];
    return `${label} in sospeso ${sinceDays(p.days)}`;
  }

  // Dopo una modifica dal tab «Fornitura»: il backend ha
  // riconciliato l'utenza. Si rilegge e si riallineano stato, Riepilogo e i
  // controlli non toccati (altrimenti Salva rimanderebbe i valori vecchi).
  onSupplyChanged(): void {
    this.supplyChanged = true;
    this.utilityService.getById(this.data.item.id).subscribe({
      next: raw => {
        const u = plainToInstance(Utility, raw);
        const item = this.data.item;
        item.supply_active = u.supply_active;
        item.activated_on = u.activated_on;
        item.ceased_on = u.ceased_on;
        item.transferred_to_third_party_id = u.transferred_to_third_party_id;
        item.transferred_on = u.transferred_on;
        item.cost_status = u.cost_status;
        item.pending_since = u.pending_since;
        item.supply_pending = u.supply_pending;
        item.cost_info = u.cost_info;
        item.maintenance_info = u.maintenance_info;
        item.update_date = u.update_date;
        item.updated_by = u.updated_by;
        this.costInfo = u.cost_info;
        this.costStatusInfo = costStatus(u.cost_info);
        this.supplyText = this.supplyTextOf();
        this.supplyBadge = this.supplyBadgeOf();
        this.holderText = this.holderTextOf(u.cost_info);
        this.pendingText = this.pendingTextOf(u.cost_info);
        this.maintenanceInfo = u.maintenance_info;
        this.maintenanceStatusInfo = maintenanceStatus(u.maintenance_info);
        this.lastModified = lastModifiedLabel(u.update_date, u.updated_by);
        this.realignPristine(u);
      },
      error: err => console.error("Errore nel riallineamento dell'utenza:", err),
    });
  }

  // Controlli non modificati qui: presi dal server. I collegamenti (immobili,
  // impianti) hanno il loro riallineamento. Lo snapshot si prende nel
  // costruttore, prima di ngOnInit e dei caricamenti: così ogni modifica fatta
  // dal codice dopo l'apertura (mappa, reset al cambio tipo) risulta diversa
  // dallo snapshot e non viene sovrascritta.
  private realignPristine(u: Utility): void {
    const skip = new Set(['asset_ids', 'plant_ids', 'utility_id']);
    // Stessi default dell'inizializzazione del form.
    const zeroDefault = new Set(['estimated_annual_consumption', 'reported_consumption_year']);
    const iso = (v: unknown) => (v instanceof Date ? toIsoDate(v) : v);
    for (const [name, control] of Object.entries(this.form.controls)) {
      if (skip.has(name) || !control.pristine) continue;
      // Cambiato dal codice (patchValue/setValue non lo rendono dirty).
      if (iso(control.value) !== iso(this.snapshot.get(name))) continue;
      const server = (u as unknown as Record<string, unknown>)[name];
      const next = name === 'water_concession'
        ? this.toDate(server)
        : name === 'budget_chapter_code_fk'
          ? this.resolveOnRelation('budgetChapter', 'budget_chapter_code_fk', u)
          : server ?? (zeroDefault.has(name) ? 0 : typeof control.value === 'string' ? '' : null);
      this.snapshot.set(name, next);
      if (iso(next) === iso(control.value)) continue;
      control.setValue(next as never, {emitEvent: false});
      control.markAsPristine();
    }
  }

  openGrant(id: number): void {
    // Una decisione di voltura sul contratto riconcilia questa utenza.
    this.navigator.openGrant(id).subscribe(saved => {
      if (saved) this.onSupplyChanged();
    });
  }

  onPositionSelected(coords: { lat: string; lng: string }): void {
    this.form.patchValue({ latitude: coords.lat, longitude: coords.lng });
  }

  onPositionCleared(): void {
    this.form.patchValue({ latitude: null, longitude: null });
  }

  // Dopo una modifica alle rilevazioni il backend ha già ricalcolato
  // effettivo/stima: allinea dati mostrati e form. La stima nel form si
  // aggiorna solo se l'utente non l'ha toccata — altrimenti "Salva"
  // rimanderebbe il vecchio valore come modificato e la marcherebbe manuale.
  onConsumptionSummary(summary: ConsumptionSummary): void {
    this.data.item.actual_consumption = summary.actual_consumption;
    this.data.item.actual_consumption_coverage_days = summary.coverage_days;
    this.data.item.estimated_consumption_source = summary.estimated_source;
    this.data.item.estimated_annual_consumption = summary.estimated_annual_consumption;
    this.data.item.estimated_consumption_set_at = summary.estimated_set_at;
    const control = this.form.controls.estimated_annual_consumption;
    if (control.pristine) {
      control.setValue(summary.estimated_annual_consumption);
      control.markAsPristine();
      // Valore del server: resta riallineabile.
      this.snapshot.set('estimated_annual_consumption', control.value);
    }
    // Una lettura con matricola nuova aggiorna la matricola dell'utenza:
    // senza riallineare il form, "Salva" la riporterebbe a quella vecchia.
    this.data.item.meter_number = summary.meter_number ?? undefined;
    const meter = this.form.controls.meter_number;
    if (meter.pristine) {
      meter.setValue(summary.meter_number ?? '');
      meter.markAsPristine();
      this.snapshot.set('meter_number', meter.value);
    }
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const result = plainToInstance(Utility, {
      id: this.data.item.id,
      ...this.form.getRawValue(),
      ...(this.isNew ? {initial_supply: this.initialSupply()} : {}),
    });
    this.dialogRef.close(result);
  }

  private initialSupply(): NonNullable<Utility['initial_supply']> {
    const v = this.supplyForm.getRawValue();
    const iso = (d: Date | null) => (d ? toIsoDate(d) : null);
    return v.active
      ? {active: true, effective_on: iso(v.effective_on)}
      : {active: false, requested_on: iso(v.requested_on)};
  }

  cancel(): void {
    this.dialogRef.close(this.supplyChanged ? SHEET_REFRESH : undefined);
  }
}
