import {ChangeDetectionStrategy, Component, inject, OnInit, QueryList, signal, ViewChild, ViewChildren} from '@angular/core';
import {FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef} from '@angular/material/dialog';
import {MatExpansionModule} from '@angular/material/expansion';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatInputModule} from '@angular/material/input';
import {MatSelectModule} from '@angular/material/select';
import {MatButtonModule} from '@angular/material/button';
import {MatTab, MatTabGroup, MatTabsModule} from '@angular/material/tabs';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatIconModule} from '@angular/material/icon';
import {plainToInstance} from 'class-transformer';
import {EditDialogData} from '../../core/components/abstract-data-table.component';
import {Asset} from './entity/asset.entity';
import {AuthService} from '../../services/auth.service';
import {OnlyNumbersDirective} from '../../core/directives/only-numbers.directive';
import {LatitudeInputDirective} from '../../core/directives/latitude-input.directive';
import {LongitudeInputDirective} from '../../core/directives/longitude-input.directive';
import {AssetNaturesService} from '../asset-nature/asset-nature.service';
import {AssetNature} from '../asset-nature/entity/asset-nature.entity';
import {AssetFunctionsService} from '../asset-function/asset-function.service';
import {AssetFunction} from '../asset-function/entity/asset-function.entity';
import {ASSET_STATUS_OPTIONS, AssetStatus} from './enum/asset-status.enum';
import {AssetService} from './asset.service';
import {TOption} from '../../core/types/option.interface';
import {normalizeToponym, toponymOptions} from '../../core/helpers/toponym';
import {destinationOptions, SpendingDestinationService} from '../spending-destinations/spending-destination.service';
import {FilterableSelectComponent} from '../../core/components/filterable-select.component';
import {HardType, HardTypeMatIcon} from '../utility-types/enum/hard-type.enum';
import {Utility} from '../utilities/entity/utility.entity';
import {LocationMapComponent} from '../../core/components/location-map.component';
import {PhotoGalleryComponent} from '../../core/components/photo-gallery.component';
import {EntityHistoryComponent} from '../../core/components/entity-history.component';
import {OpenReportsState, ProntopaReportsComponent, ProntopaReportsService} from '../../core/components/prontopa-reports.component';
import {PhotosService} from '../../services/photos.service';
import {ICON_FALLBACK} from '../../core/helpers/material-icons';
import {UtilityTypesService} from '../utility-types/utility-types.service';
import {UtilityType} from '../utility-types/entity/utility-type.entity';
import {PlantService} from '../plants/plant.service';
import {Plant, PLANT_TYPE_ICON, PLANT_TYPE_LABEL, POSITION_LABEL} from '../plants/plant.model';
import {UtilizerGrantService} from '../utilizer-grant/utilizer-grant.service';
import {UtilizerGrant} from '../utilizer-grant/entity/utilizer-grant.entity';
import {DIRECTION_LABEL, formatEuro, KIND_LABEL} from '../utilizer-grant/real-estate-contract.model';
import {EntitySheetComponent} from '../../core/components/entity-sheet/entity-sheet.component';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import {TabLabelComponent} from '../../core/components/entity-sheet/tab-label.component';
import {PreviewCardComponent, PreviewItem} from '../../core/components/entity-sheet/preview-card.component';
import {LinkedColumn, LinkedTableComponent, RowIcon} from '../../core/components/entity-sheet/linked-table.component';
import {
  assetStatus,
  grantStatus,
  inspectionStatusInfo,
  unclassifiedStatus,
  plantStatus,
  StatusInfo,
  utilityStatus,
  isInChargeUtility,
} from '../../core/helpers/entity-status';
import {dateIt, hasAnyValue, hasInvalid, isEditorRole, lastModifiedLabel, selectTab} from '../../core/components/entity-sheet/sheet-utils';
import {EntityNavigatorService, nameFrom} from '../../core/services/entity-navigator.service';
import {partyNames} from '../../core/helpers/party-name.helper';
import {SpendingService} from '../spending/spending.service';
import {PerimeterCostsTabComponent} from '../spending/perimeter-costs-tab.component';
import {last12Months} from '../spending/perimeter-costs.helpers';
import {ComplexService} from '../complexes/complex.service';
import {ConfirmDialogComponent, ConfirmDialogData} from '../../core/components/confirm-dialog.component';
import {CadastralUnit, cadastralUnitLabel} from './entity/cadastral-unit';
import {BrandingService} from '../../services/branding.service';
import {
  CADASTRAL_STATUS_LABEL,
  CONSTRUCTION_PERIOD_LABEL,
  ConstructionPeriod,
  HERITAGE_CONSTRAINT_LABEL,
  HeritageConstraint,
  LEGAL_NATURE_LABEL,
  LegalNature,
  MEF_BUILDING_TYPE_LABEL,
  MEF_PURPOSE_LABEL,
  MEF_USAGE_LABEL,
  optionsOf,
} from './mef-domains';
import {EntityDocumentsComponent} from '../acts/entity-documents.component';

// Testo trim, vuoto = null (campi facoltativi delle unità catastali).
const textOrNull = (v: unknown): string | null => {
  const t = v == null ? '' : `${v}`.trim();
  return t === '' ? null : t;
};

interface UtilitySection {
  type: HardType;
  label: string;
  icon: string;
  color: string;
  rows: Utility[];
}

interface UtilityTypeButton {
  value: HardType;
  label: string;
  icon: string;
  color: string;
}

@Component({
  selector: 'app-asset-edit-dialog',
  standalone: true,
  imports: [EntityDocumentsComponent,
    ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule,
    MatTabsModule, MatTooltipModule, MatIconModule, MatExpansionModule, OnlyNumbersDirective, LatitudeInputDirective,
    LongitudeInputDirective, LocationMapComponent, PhotoGalleryComponent, EntityHistoryComponent,
    EntitySheetComponent, StatusBadgeComponent, TabLabelComponent, PreviewCardComponent, LinkedTableComponent, FilterableSelectComponent,
    PerimeterCostsTabComponent, ProntopaReportsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './asset-edit-dialog.component.html',
  styles: [`
    .classification-field { display: flex; align-items: flex-start; gap: 4px; }
    .classification-field app-filterable-select { flex: 1 1 auto; min-width: 0; }
    .classification-help { margin-top: 16px; color: var(--sheet-muted); cursor: help; }
    /* Colonne a larghezza fissa e campi che si stringono (Material ha una
       larghezza minima di 180px): la tabella sta nella scheda senza scorrere. */
    .units-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .units-table ::ng-deep .mat-mdc-form-field-infix { width: auto; min-width: 0; }
    .units-table th { text-align: left; font-weight: 600; color: var(--sheet-muted); padding: 4px 6px; white-space: nowrap; }
    .units-table td { padding: 0 6px; vertical-align: top; }
    .units-table mat-form-field { width: 100%; }
    .units-table .col-short { width: 80px; }
    @media (max-width: 700px) { .units-table .col-short { width: 56px; } .units-table td { padding: 0 2px; } }
    .units-table .col-action { width: 48px; padding-top: 8px; }
    .mef-list { display: grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin: 0; }
    .mef-list dt { color: var(--sheet-muted); }
    .mef-list dd { margin: 0; }
  `],
})
export class AssetEditDialogComponent implements OnInit {
  private fb = inject(FormBuilder);
  private destinations = inject(SpendingDestinationService);
  private dialogRef = inject(MatDialogRef<AssetEditDialogComponent, Asset | undefined>);
  private authService = inject(AuthService);
  private naturesService = inject(AssetNaturesService);
  private functionsService = inject(AssetFunctionsService);
  private assetService = inject(AssetService);
  private photosService = inject(PhotosService);
  private utilityTypesService = inject(UtilityTypesService);
  private plantService = inject(PlantService);
  private grantService = inject(UtilizerGrantService);
  private navigator = inject(EntityNavigatorService);
  private prontopaReports = inject(ProntopaReportsService);
  private complexService = inject(ComplexService);
  private dialog = inject(MatDialog);
  protected data = inject<EditDialogData<Asset>>(MAT_DIALOG_DATA);

  @ViewChild(MatTabGroup) tabGroup?: MatTabGroup;
  @ViewChildren(MatTab) tabList?: QueryList<MatTab>;

  isNew = this.data.mode === 'create';
  // Tab Documenti: allegati + atti collegati (si aggiorna alla prima apertura).
  documentCount: number | null = null;
  // Tab Segnalazioni: null finché non arriva la risposta o se il collegamento è spento.
  readonly prontopa = signal<OpenReportsState | null>(null);
  private spendingService = inject(SpendingService);
  // Impostazione dell'ente: catasto senza sezioni = colonna nascosta.
  readonly withSection = inject(BrandingService).current().cadastral_sections !== false;
  // Spesa da fatture per anno (Riepilogo).
  // Spesa degli ultimi 12 mesi (stessa regola del tab Costi e consumi).
  lastYearSpend: number | null = null;
  readonly eur = (n: number): string => formatEuro(n);
  readonly canEdit = isEditorRole(this.authService.getCurrentUser()?.role);
  readonly lastModified = lastModifiedLabel(this.data.item.update_date, this.data.item.updated_by);

  natures: AssetNature[] = [];
  private allFunctions: AssetFunction[] = [];
  natureSelectOptions: TOption[] = [];
  destinationOptions: TOption[] = [];
  functionSelectOptions: TOption[] = [];
  statusOptions = ASSET_STATUS_OPTIONS;

  // Regola di classificazione in ordine fisso: la prima risposta "sì"
  // decide, così due operatori classificano lo stesso oggetto allo stesso
  // modo (stessa regola del seed in 1790400000000-AddAssetClassification).
  readonly classificationRule = [
    `Rispondere nell'ordine, la prima risposta "sì" decide:`,
    `1. È un edificio chiuso, con muri e tetto, anche piccolo (es. chiosco)? → Fabbricato`,
    `2. È un dispositivo o un punto di fornitura tecnico (punto luce, semaforo, fontana, presa, pompa, cabina)? → Impianto`,
    `3. È un'opera costruita non chiusa (tribuna, pensilina, ponte, palco fisso, gazebo, colombario, monumento)? → Manufatto`,
    `4. Altrimenti è una superficie scoperta (parco, piazza, parcheggio, rotatoria, campo, terreno) → Area`,
  ].join('\n');

  // Obbligatori per immobili nuovi e per quelli già classificati (non devono
  // poter tornare vuoti); un immobile ancora incompleto si salva lo stesso
  // (resta nell'anomalia "Immobili senza natura o funzione").
  mustClassify = this.isNew || (this.data.item.nature_id != null && this.data.item.function_id != null);
  categoryOptions: TOption[] = this.assetService.categoryOptions();
  // Valore salvato in minuscolo («via») = voce dell'elenco; fuori elenco resta sceglibile.
  toponomyOptions: TOption[] = toponymOptions(this.data.item.toponym);
  ownershipOptions: TOption[] = [
    {label: 'Sì', value: 1},
    {label: 'No', value: 0}
  ];

  readonly legalNatureOptions = optionsOf(LEGAL_NATURE_LABEL);
  readonly constructionPeriodOptions = optionsOf(CONSTRUCTION_PERIOD_LABEL);
  readonly heritageOptions = optionsOf(HERITAGE_CONSTRAINT_LABEL);
  // Si/No; null = non noto.
  readonly triStateOptions = [{label: 'Sì', value: true}, {label: 'No', value: false}];

  private unitGroup = (u?: CadastralUnit): FormGroup =>
    this.fb.group({
      section: [u?.section ?? null, Validators.maxLength(5)],
      sheet: [u?.sheet ?? '', [Validators.required, Validators.maxLength(50)]],
      parcel: [u?.parcel ?? '', [Validators.required, Validators.maxLength(50)]],
      subordinate: [u?.subordinate ?? null, Validators.maxLength(50)],
      category: [u?.category ?? null],
      cadastral_income: [(u?.cadastral_income ?? null) as number | null],
    });

  form = this.fb.group({
    asset_name: [this.data.item.asset_name ?? '', Validators.required],
    nature_id: [this.data.item.nature_id ?? null, this.mustClassify ? Validators.required : []],
    function_id: [this.data.item.function_id ?? null, this.mustClassify ? Validators.required : []],
    spending_destination_id: [this.data.item.spending_destination_id ?? null],
    status: [this.data.item.status ?? AssetStatus.ATTIVO, Validators.required],
    ownership: [this.data.item.ownership ?? 1],
    toponym: [normalizeToponym(this.data.item.toponym) || null],
    address: [this.data.item.address ?? null],
    civic_number: [this.data.item.civic_number ?? null],
    municipality: [this.data.item.municipality ?? null],
    zip_code: [this.data.item.zip_code ?? null],
    services_and_artifacts: [this.data.item.services_and_artifacts ?? null],
    latitude: [this.data.item.latitude ?? null],
    longitude: [this.data.item.longitude ?? null],
    area_sqm: [this.data.item.area_sqm ?? null],
    cadastral_units: this.fb.array<FormGroup>(
      [...(this.data.item.cadastralUnits ?? [])]
        .sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
        .map(u => this.unitGroup(u)),
    ),
    reference_area_sqm: [this.data.item.reference_area_sqm ?? null],
    appurtenance_area_sqm: [this.data.item.appurtenance_area_sqm ?? null],
    volume_m3: [this.data.item.volume_m3 ?? null],
    construction_period: [(this.data.item.construction_period ?? null) as ConstructionPeriod | null],
    legal_nature: [(this.data.item.legal_nature ?? null) as LegalNature | null],
    heritage_constraint: [(this.data.item.heritage_constraint ?? null) as HeritageConstraint | null],
    federal_transfer: [(this.data.item.federal_transfer ?? null) as boolean | null],
    confiscated: [(this.data.item.confiscated ?? null) as boolean | null],
    associated_building: [this.data.item.associated_building ?? null],
    complex_id: [(this.data.item.complex_id ?? null) as number | null],
    specific_details: [this.data.item.specific_details ?? null],
    memo: [this.data.item.memo ?? null],
  });

  photoCount: number | null = null;

  // Opzioni della select Complesso (cache).
  complexOptions: TOption[] = [];

  // Collegamenti: campi cache, aggiornati solo su load/aggiunta/salvataggio.
  utilitySections: UtilitySection[] = [];
  missingUtilityTypes: UtilityTypeButton[] = [];
  utilityPreview: PreviewItem[] = [];
  plants: Plant[] = [];
  plantPreview: PreviewItem[] = [];
  grants: UtilizerGrant[] = [];
  grantPreview: PreviewItem[] = [];

  // Serve ad "Aggiungi utenza" per pre-selezionare il UtilityType giusto in
  // base al tipo, dato che il form utenza lavora per id di UtilityType.
  private utilityTypeIdByHardType = new Map<HardType, number>();

  readonly utilityColumns: LinkedColumn<Utility>[] = [
    {label: 'POD/PDR', value: u => u.utility_id ?? ''},
    {label: 'Codice cliente fornitore', value: u => u.utility_code ?? ''},
    {label: 'Contatore', value: u => u.meter_number ?? ''},
    {label: 'Inizio fornitura', value: u => dateIt(u.supply_start_date)},
  ];
  readonly utilityStatusOf = (u: Utility): StatusInfo => utilityStatus(u);

  readonly plantColumns: LinkedColumn<Plant>[] = [
    {label: 'Tipo', value: p => PLANT_TYPE_LABEL[p.type]},
    {label: 'Codice', value: p => p.code},
    {label: 'Nome', value: p => p.name},
    {label: 'Posizione', value: p => POSITION_LABEL[p.position_quality] ?? ''},
    {label: 'Utenze', value: p => (p.utilities ?? []).map(u => u.utility_id).join(', ')},
  ];
  readonly plantIconOf = (p: Plant): RowIcon => ({icon: PLANT_TYPE_ICON[p.type], color: 'var(--entity-plant)'});
  readonly plantStatusOf = (p: Plant): StatusInfo | null => inspectionStatusInfo(p.inspection_status);

  readonly grantColumns: LinkedColumn<UtilizerGrant>[] = [
    {label: 'Direzione', value: g => (g.direction ? DIRECTION_LABEL[g.direction] : '')},
    {label: 'Tipo', value: g => (g.kind ? KIND_LABEL[g.kind] : '')},
    {label: 'Parti', value: g => partyNames(g.parties)},
    {label: 'Oggetto', value: g => g.subject ?? ''},
    {label: 'Canone annuo', value: g => formatEuro(g.annual_rent)},
    {label: 'Scadenza', value: g => dateIt(g.effective_end_date)},
  ];
  readonly grantStatusOf = (g: UtilizerGrant): StatusInfo => grantStatus(g.computed_status);

  constructor() {
    if (!this.canEdit) {
      this.form.disable();
    } else {
      this.syncFunctionEnabled();
      // Cambio natura: la funzione scelta potrebbe non essere più ammessa.
      this.form.controls.nature_id.valueChanges.subscribe(() => {
        this.refreshFunctionOptions();
        const fid = this.form.controls.function_id.value;
        // Tipologia svuotata (testo digitato): la funzione resta, torna valida riscegliendola.
        if (fid != null && this.form.controls.nature_id.value != null && !this.functionOptions().some(f => f.id === fid)) {
          this.form.controls.function_id.setValue(null);
        }
        this.syncFunctionEnabled();
      });
    }
  }

  // Funzione selezionabile solo dopo la natura (le funzioni ammesse
  // dipendono dalla natura).
  private syncFunctionEnabled(): void {
    const fn = this.form.controls.function_id;
    if (this.form.controls.nature_id.value == null) fn.disable({emitEvent: false});
    else fn.enable({emitEvent: false});
  }

  ngOnInit(): void {
    this.destinations.list().subscribe(list => (this.destinationOptions = destinationOptions(list)));
    if (!this.isNew) {
      const p = last12Months(new Date());
      this.spendingService.assetSpend(this.data.item.id, p.from, p.to).subscribe({
        next: s => this.lastYearSpend = s.spend,
        error: err => console.error('Errore nel caricamento della spesa da fatture:', err)
      });
    }
    this.loadNatures();
    this.loadFunctions();
    this.loadComplexes();
    this.utilityTypesService.search({deleted: false}).subscribe({
      next: (data: UtilityType[]) => {
        this.utilityTypeIdByHardType.clear();
        for (const t of data) {
          if (!this.utilityTypeIdByHardType.has(t.hard_type)) this.utilityTypeIdByHardType.set(t.hard_type, t.id);
        }
      },
      error: err => console.error('Errore nel caricamento dei Tipi Utenza:', err)
    });
    this.refreshUtilities();
    if (!this.isNew) {
      // Conteggio "Foto (N)" prima di aprire il tab (lazy): solo metadati.
      this.photosService.list('asset', this.data.item.id).subscribe({
        next: photos => this.photoCount = photos.length,
        error: () => {}
      });
      this.loadPlants();
      this.loadGrants();
      this.prontopaReports.openReports('asset', this.data.item.id).subscribe(r => this.prontopa.set(r));
    }
  }

  // Icona header: segue la funzione selezionata nel form, stesso fallback dei
  // marker mappa.
  currentAssetIcon(): string {
    const fid = this.form.controls.function_id.value;
    const fn = this.allFunctions.find(f => f.id === fid);
    return fn?.icon || ICON_FALLBACK;
  }

  private loadNatures(after?: () => void): void {
    this.naturesService.search({deleted: false} as never).subscribe({
      next: data => {
        this.natures = data;
        this.natureSelectOptions = data
          .map(n => ({label: n.name, value: n.id, icon: n.icon || 'category'}))
          .sort((a, b) => a.label.localeCompare(b.label));
        this.refreshFunctionOptions();
        after?.();
      },
      error: err => console.error('Errore nel caricamento delle tipologie immobile:', err)
    });
  }

  private loadFunctions(): void {
    this.functionsService.search({deleted: false} as never).subscribe({
      next: data => this.allFunctions = data,
      error: err => console.error('Errore nel caricamento delle funzioni immobile:', err)
    });
  }

  private loadComplexes(after?: () => void): void {
    this.complexService.list().subscribe({
      next: list => {
        this.complexOptions = list
          .map(c => ({label: c.name, value: c.id, icon: 'domain'}))
          .sort((a, b) => a.label.localeCompare(b.label));
        after?.();
      },
      error: err => console.error('Errore nel caricamento dei complessi:', err)
    });
  }

  // Il complesso nuovo nasce già con questo immobile (se salvato).
  newComplex(text: string): void {
    const assetIds = this.data.item.id ? [this.data.item.id] : [];
    this.navigator.createComplex({name: nameFrom(text), asset_ids: assetIds}).subscribe(c => {
      if (!c) return;
      this.loadComplexes(() => this.form.controls.complex_id.setValue(c.id));
      this.form.controls.complex_id.markAsDirty();
    });
  }

  // Dalla scheda complesso l'immobile può essere stato scollegato o spostato:
  // se qui il campo non è stato toccato, si riallinea al server.
  openComplex(): void {
    const id = this.form.controls.complex_id.value;
    if (!id) return;
    this.navigator.openComplex(id).subscribe(saved => {
      if (!saved) return;
      this.loadComplexes();
      const control = this.form.controls.complex_id;
      if (!this.data.item.id || control.dirty) return;
      this.assetService.getById(this.data.item.id).subscribe(a => {
        if (control.dirty) return;
        control.setValue(a.complex_id ?? null);
        control.markAsPristine();
      });
    });
  }

  // Funzioni ammesse dalla tipologia scelta, come opzioni della select (cache).
  private refreshFunctionOptions(): void {
    this.functionSelectOptions = this.functionOptions()
      .map(f => ({label: f.name, value: f.id, icon: f.icon || 'apartment'}))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  newNature(text: string): void {
    this.navigator.createAssetNature({name: nameFrom(text)}).subscribe(n => {
      if (!n) return;
      this.loadNatures(() => this.form.controls.nature_id.setValue(n.id));
      this.form.controls.nature_id.markAsDirty();
    });
  }

  // La funzione nuova entra tra le ammesse della tipologia (navigatore): prima
  // si ricaricano le tipologie, poi si imposta, altrimenti verrebbe azzerata.
  newFunction(text: string): void {
    const natureId = this.form.controls.nature_id.value;
    this.navigator.createAssetFunction(natureId, {name: nameFrom(text)}).subscribe(f => {
      if (!f) return;
      this.loadFunctions();
      this.loadNatures(() => this.form.controls.function_id.setValue(f.id));
      this.form.controls.function_id.markAsDirty();
    });
  }

  functionOptions(): AssetFunction[] {
    const nature = this.natures.find(n => n.id === this.form.controls.nature_id.value);
    return nature?.functions ?? [];
  }

  selectedNature(): AssetNature | undefined {
    return this.natures.find(n => n.id === this.form.controls.nature_id.value);
  }

  selectedFunction(): AssetFunction | undefined {
    return this.allFunctions.find(f => f.id === this.form.controls.function_id.value);
  }

  statusInfo(): StatusInfo {
    return assetStatus(this.form.controls.status.value);
  }

  // Sui dati salvati, non sul form: sparisce dopo il Salva.
  legacyBadge(): StatusInfo | null {
    return this.isNew ? null : unclassifiedStatus(this.data.item.nature_id, this.data.item.function_id);
  }

  titleText(): string {
    return this.isNew ? 'Nuovo immobile' : (this.form.controls.asset_name.value || 'Immobile senza nome');
  }

  addressLine(): string {
    const v = this.form.getRawValue();
    const street = [v.toponym, v.address, v.civic_number].filter(Boolean).join(' ');
    return [street, v.municipality].filter(Boolean).join(', ');
  }

  invalid(...names: string[]): boolean {
    return hasInvalid(this.form, ...names);
  }

  filled(...names: string[]): boolean {
    return hasAnyValue(this.form, ...names);
  }

  // Tab «Documenti e foto»: somma dei conteggi noti.
  documentsAndPhotos(): number | null {
    return this.documentCount === null && this.photoCount === null
      ? null : (this.documentCount ?? 0) + (this.photoCount ?? 0);
  }

  goTo(label: string): void {
    selectTab(this.tabGroup, this.tabList, label);
  }

  utilityCount(): number {
    return this.data.item.utilities?.length ?? 0;
  }

  hasOverdueInspections(): boolean {
    return this.plants.some(p => p.inspection_status === 'OVERDUE');
  }

  hasExpiredGrants(): boolean {
    return this.grants.some(g => g.computed_status === 'EXPIRED');
  }

  private refreshUtilities(): void {
    const all = this.data.item.utilities ?? [];
    const types = HardType.items();
    this.utilitySections = types
      .map(t => ({
        type: t.value, label: t.label, icon: HardTypeMatIcon[t.value], color: t.color,
        rows: all.filter(u => u.utilityType?.hard_type === t.value),
      }))
      .filter(s => s.rows.length > 0);
    this.missingUtilityTypes = types
      .filter(t => !this.utilitySections.some(s => s.type === t.value))
      .map(t => ({value: t.value, label: t.label, icon: HardTypeMatIcon[t.value], color: t.color}));
    // Riepilogo: una riga per tipo con il conteggio (l'elenco sta nel tab).
    this.utilityPreview = this.utilitySections.map((s, i) => {
      // Attive = in carico al Comune (le volturate non contano).
      const active = s.rows.filter(u => isInChargeUtility(u)).length;
      return {
        id: -(i + 1), label: s.label, icon: s.icon, color: s.color,
        sublabel: `${s.rows.length} ${s.rows.length === 1 ? 'utenza' : 'utenze'}, ${active} ${active === 1 ? 'attiva' : 'attive'}`,
      };
    });
  }

  private loadPlants(): void {
    this.plantService.list({asset_id: this.data.item.id}).subscribe({
      next: rows => {
        this.plants = rows;
        this.plantPreview = rows.map(p => ({
          id: p.id, label: `${p.code} — ${p.name}`, sublabel: PLANT_TYPE_LABEL[p.type],
          icon: PLANT_TYPE_ICON[p.type], color: 'var(--entity-plant)', status: plantStatus(p.status),
        }));
      },
      error: err => console.error('Errore caricamento impianti:', err),
    });
  }

  private loadGrants(): void {
    this.grantService.search({asset_id: this.data.item.id} as never).subscribe({
      next: rows => {
        this.grants = rows;
        this.grantPreview = rows
          .filter(g => g.computed_status === 'ACTIVE' || g.computed_status === 'EXPIRING')
          .map(g => ({
            id: g.id, label: partyNames(g.parties) || `#${g.id}`,
            sublabel: [g.kind ? KIND_LABEL[g.kind] : null, g.subject].filter(Boolean).join(' · '),
            icon: 'real_estate_agent', color: 'var(--entity-grant)', status: grantStatus(g.computed_status),
          }));
      },
      error: err => console.error('Errore caricamento contratti immobiliari:', err),
    });
  }

  addUtility(hardType: HardType): void {
    const prefill = Utility.create({
      asset_ids: [this.data.item.id],
      assets: [this.data.item],
      utility_type_id_fk: this.utilityTypeIdByHardType.get(hardType) ?? undefined,
    });
    this.navigator.createUtility(prefill).subscribe(created => {
      if (!created) return;
      // La POST non popola le relazioni: senza questo stub la nuova utenza
      // resterebbe invisibile nella sua sezione finché non si riapre.
      created.utilityType = {hard_type: hardType} as UtilityType;
      this.data.item.utilities = [...(this.data.item.utilities ?? []), created];
      this.refreshUtilities();
    });
  }

  openUtility(id: number): void {
    this.navigator.openUtility(id).subscribe(saved => {
      if (!saved) return;
      const stillLinked = saved.assets?.some(a => a.id === this.data.item.id) ?? true;
      const others = (this.data.item.utilities ?? []).filter(u => u.id !== saved.id);
      this.data.item.utilities = stillLinked ? [...others, saved] : others;
      this.refreshUtilities();
      // L'utenza può aver cambiato i suoi impianti: colonna Utenze del tab Impianti.
      this.loadPlants();
    });
  }

  openPlant(id: number): void {
    this.navigator.openPlant(id).subscribe(saved => {
      if (saved) this.loadPlants();
    });
  }

  createPlant(): void {
    this.navigator.createPlant(this.data.item.id).subscribe(saved => {
      if (saved) this.loadPlants();
    });
  }

  openGrant(id: number): void {
    this.navigator.openGrant(id).subscribe(saved => {
      if (saved) this.loadGrants();
    });
  }

  createGrant(): void {
    this.navigator.createGrant({asset_ids: [this.data.item.id]}).subscribe(saved => {
      if (saved) this.loadGrants();
    });
  }

  get units(): FormArray<FormGroup> {
    return this.form.controls.cadastral_units;
  }

  addUnit(): void {
    this.units.push(this.unitGroup());
    this.units.markAsDirty();
  }

  removeUnit(index: number): void {
    const u = this.units.at(index).getRawValue() as CadastralUnit;
    const label = u.sheet || u.parcel ? cadastralUnitLabel(u, this.withSection) : 'unità vuota';
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        data: {title: 'Rimuovi unità catastale', message: `Rimuovere ${label}?`, confirmLabel: 'Rimuovi', danger: true},
      })
      .afterClosed()
      .subscribe(ok => {
        if (!ok) return;
        this.units.removeAt(index);
        this.units.markAsDirty();
      });
  }

  // Pallino del tab Catasto e patrimonio.
  cadastreFilled(): boolean {
    return this.units.length > 0 || this.filled(
      'area_sqm', 'reference_area_sqm', 'appurtenance_area_sqm', 'volume_m3', 'construction_period',
      'services_and_artifacts', 'legal_nature', 'heritage_constraint', 'federal_transfer', 'confiscated',
    );
  }

  // Tipologia e finalità MEF si impostano sulla funzione salvata dell'immobile.
  openFunction(): void {
    const id = this.data.item.function_id;
    if (!id) return;
    this.navigator.openAssetFunction(id).subscribe(saved => {
      if (saved) this.loadFunctions();
    });
  }

  // Sezione "Per il MEF": valori calcolati dal backend all'ultimo salvataggio.
  readonly mef = this.data.item.mef ?? null;
  readonly mefUsageLabel = this.mef ? MEF_USAGE_LABEL[this.mef.usage] : '';
  readonly mefCadastralLabel = this.mef ? CADASTRAL_STATUS_LABEL[this.mef.cadastral_status] : '';
  readonly mefBuildingTypeLabel = this.mef?.building_type ? MEF_BUILDING_TYPE_LABEL[this.mef.building_type] : null;
  readonly mefPurposeLabel = this.mef?.purpose ? MEF_PURPOSE_LABEL[this.mef.purpose] : null;

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const {cadastral_units, ...values} = this.form.getRawValue();
    const result = plainToInstance(Asset, {
      id: this.data.item.id,
      ...values,
    });
    // Unità inviate solo se toccate (o immobile nuovo): assenti = invariate.
    if (this.isNew || this.units.dirty) {
      result.cadastral_units = (cadastral_units as CadastralUnit[]).map(u => ({
        section: textOrNull(u.section),
        sheet: `${u.sheet}`.trim(),
        parcel: `${u.parcel}`.trim(),
        subordinate: textOrNull(u.subordinate),
        category: textOrNull(u.category),
        cadastral_income: textOrNull(u.cadastral_income) === null ? null : Number(u.cadastral_income),
      }));
    }
    this.dialogRef.close(result);
  }

  cancel(): void {
    this.dialogRef.close(undefined);
  }

  onPositionSelected(coords: { lat: string; lng: string }): void {
    this.form.patchValue({ latitude: coords.lat, longitude: coords.lng });
  }

  onPositionCleared(): void {
    this.form.patchValue({ latitude: null, longitude: null });
  }
}
