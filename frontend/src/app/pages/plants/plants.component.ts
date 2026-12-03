import {AfterViewInit, ChangeDetectionStrategy, Component, inject, OnInit, ViewChild} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {ActivatedRoute, Router} from '@angular/router';
import {MatDialog} from '@angular/material/dialog';
import {MatTableDataSource, MatTableModule} from '@angular/material/table';
import {MatSort, MatSortModule} from '@angular/material/sort';
import {MatPaginator, MatPaginatorModule, PageEvent} from '@angular/material/paginator';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatInputModule} from '@angular/material/input';
import {MatSelectModule} from '@angular/material/select';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {ListRowDirective} from '../../core/components/list/list-row.directive';
import {RowMenuComponent} from '../../core/components/list/row-menu.component';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import {TypeCountsComponent} from '../../core/components/type-counts.component';
import {inspectionStatusInfo, plantStatus, positionStatusInfo} from '../../core/helpers/entity-status';
import {listSortData, readSavedSort, saveSort} from '../../core/helpers/list-sort';
import {ConfirmDialogComponent, ConfirmDialogData} from '../../core/components/confirm-dialog.component';
import {PlantFilters, PlantService} from './plant.service';
import {
  INSPECTION_LABEL,
  Plant,
  PLANT_STATUS_LABEL,
  PLANT_TYPE_ICON,
  PLANT_TYPE_LABEL,
  PlantType,
  POSITION_LABEL,
} from './plant.model';
import {PlantEditDialogComponent, PlantEditDialogData} from './plant-edit-dialog.component';
import {ToastService} from '../../core/services/toast.service';
import {openSheet} from '../../core/components/entity-sheet/sheet-utils';
import {ListFiltersComponent} from '../../core/components/list/list-filters.component';
import {ListToolbarComponent} from '../../core/components/list/list-toolbar.component';
import type {FilterValues} from '../../core/components/list/filter-def';
import {fromQueryParams, toSearchParams} from '../../core/components/list/filter-values';
import {PLANT_SIGNALS, plantFilters} from './plants-filters';
import {ActiveSignal, ListSignalsComponent} from '../../core/components/list/list-signals.component';
import type {FilterChip} from '../../core/components/list/filter-def';
import type {IColumnDef} from '../../core/interfaces/column-def.interface';

// Colonne visibili ricordate (tutte, se nessuna scelta salvata).
const COLUMNS_KEY = 'columns:plants';
const readColumns = (all: IColumnDef[]): IColumnDef[] => {
  try {
    const fields: string[] = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? '[]');
    const cols = all.filter(c => fields.includes(c.field));
    return cols.length ? cols : all;
  } catch {
    return all;
  }
};

// Righe per pagina ricordate, come negli elenchi su AbstractDataTableComponent.
const PAGE_SIZE_KEY = 'list-page-size:Impianti';
const readPageSize = (): number => {
  try {
    const n = Number(localStorage.getItem(PAGE_SIZE_KEY));
    return [25, 50, 100].includes(n) ? n : 25;
  } catch {
    return 25;
  }
};


// Impianti di ogni tipo (termici, ascensori, antincendio, fontane, punti luce…).
// Filtri lato server (tipo/stato/verifiche/posizione), ricerca libera lato
// client sui risultati caricati.
@Component({
  selector: 'app-plants',
  standalone: true,
  imports: [
    FormsModule, MatTableModule, MatSortModule, MatPaginatorModule, MatButtonModule, MatIconModule,
    MatTooltipModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatProgressBarModule,
    ListFiltersComponent, ListToolbarComponent, ListSignalsComponent, ListRowDirective, RowMenuComponent,
    StatusBadgeComponent, TypeCountsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="app-list-page">
      <div class="app-list-head">
        <h1>Impianti</h1>
        <p class="list-subtitle">Impianti tecnologici degli immobili e del territorio: dati tecnici, verifiche periodiche, utenze collegate.</p>
      </div>

      <app-list-filters [defs]="filterDefs" [values]="filterValues" placeholder="Cerca codice, nome, indirizzo, immobile, utenza..."
                        (valuesChange)="onFilters($event)" (quickSearch)="query = $event; applyFilter()"
                        [extraChips]="signalChips" (extraChipRemoved)="setSignal(null)" [items]="dataSource.filteredData">
        <app-list-signals [signals]="signals" [reloadToken]="signalsToken" [activeKey]="signal?.key ?? null" (selected)="setSignal($event)"></app-list-signals>
        <app-list-toolbar [count]="dataSource.filteredData.length" [inline]="true" createLabel="Nuovo impianto"
                          [columns]="allColumns" [selectedColumns]="selectedColumns"
                          (selectedColumnsChange)="onColumnsChange($event)"
                          [exportable]="true" (export)="exportCsv()" (create)="openDialog()"></app-list-toolbar>
      </app-list-filters>

      <div class="app-list-body">
        @if (loading) {
          <mat-progress-bar mode="indeterminate"></mat-progress-bar>
        }
        <div class="app-list-scroll">
          <table mat-table [dataSource]="dataSource" matSort [matSortActive]="savedSort.active" [matSortDirection]="savedSort.direction" class="app-list-table">
            <ng-container matColumnDef="actions" stickyEnd>
              <th mat-header-cell *matHeaderCellDef class="col-actions"><span class="cdk-visually-hidden">Azioni</span></th>
              <td mat-cell *matCellDef="let item" class="col-actions">
                <app-row-menu (open)="openDialog(item)" (remove)="remove(item)"></app-row-menu>
              </td>
            </ng-container>
            <ng-container matColumnDef="type">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Tipo</th>
              <td mat-cell *matCellDef="let item" class="col-icon">
                <mat-icon class="cell-type-icon" [matTooltip]="typeLabel[asPlant(item).type]" [attr.aria-label]="typeLabel[asPlant(item).type]">{{ typeIcon[asPlant(item).type] }}</mat-icon>
              </td>
            </ng-container>
            <ng-container matColumnDef="code">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Codice</th>
              <td mat-cell *matCellDef="let item">{{ item.code }}</td>
            </ng-container>
            <ng-container matColumnDef="name">
              <th mat-header-cell *matHeaderCellDef mat-sort-header class="cell-grow">Nome</th>
              <td mat-cell *matCellDef="let item" class="cell-grow">
                <span class="cell-title">{{ item.name }}</span>
                @if (item.address) { <span class="cell-sub">{{ item.address }} {{ item.civic_number ?? '' }}</span> }
              </td>
            </ng-container>
            <ng-container matColumnDef="asset">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Immobili</th>
              <td mat-cell *matCellDef="let item" class="cell-long">
                <span class="clamp" [matTooltip]="assetsText(item)" matTooltipShowDelay="400">{{ assetsText(item) }}</span>
              </td>
            </ng-container>
            <ng-container matColumnDef="utilities">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Utenze</th>
              <td mat-cell *matCellDef="let item" [matTooltip]="utilitiesText(item)" matTooltipShowDelay="400">
                <app-type-counts [utilities]="item.utilities"></app-type-counts>
              </td>
            </ng-container>
            <ng-container matColumnDef="position">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Posizione</th>
              <td mat-cell *matCellDef="let item"><app-status-badge size="sm" [info]="positionTag(asPlant(item).position_quality)"></app-status-badge></td>
            </ng-container>
            <ng-container matColumnDef="inspection">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Verifiche</th>
              <td mat-cell *matCellDef="let item">
                @if (inspectionTag(asPlant(item).inspection_status); as tag) { <app-status-badge size="sm" [info]="tag"></app-status-badge> }
              </td>
            </ng-container>
            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Stato</th>
              <td mat-cell *matCellDef="let item"><app-status-badge size="sm" [info]="statusTag(asPlant(item).status)"></app-status-badge></td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="columns; sticky: true"></tr>
            <tr mat-row *matRowDef="let row; columns: columns;"
                (appListRow)="openDialog(row)" [appListRowLink]="'/plants?selectedId=' + row.id" [appListRowLastOpened]="row.id === lastOpenedId"></tr>
            <tr class="mat-row" *matNoDataRow>
              <td class="mat-cell" [attr.colspan]="columns.length">Nessun impianto trovato.</td>
            </tr>
          </table>
        </div>
        <mat-paginator [pageSizeOptions]="[25, 50, 100]" [pageSize]="pageSize" showFirstLastButtons (page)="onPage($event)"></mat-paginator>
      </div>
    </div>
  `,
})
export class PlantsComponent implements OnInit, AfterViewInit {
  private service = inject(PlantService);
  private dialog = inject(MatDialog);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  @ViewChild(MatSort) sort!: MatSort;
  @ViewChild(MatPaginator) paginator!: MatPaginator;

  readonly allColumns: IColumnDef[] = [
    {field: 'type', header: 'Tipo'}, {field: 'code', header: 'Codice'}, {field: 'name', header: 'Nome'},
    {field: 'asset', header: 'Immobili'}, {field: 'utilities', header: 'Utenze'}, {field: 'position', header: 'Posizione'},
    {field: 'inspection', header: 'Verifiche'}, {field: 'status', header: 'Stato'},
  ];
  selectedColumns: IColumnDef[] = readColumns(this.allColumns);

  get columns(): string[] {
    return [...this.selectedColumns.map(c => c.field), 'actions'];
  }

  readonly savedSort = readSavedSort('Impianti');
  lastOpenedId: number | null = null;
  readonly positionTag = positionStatusInfo;
  readonly inspectionTag = inspectionStatusInfo;
  readonly statusTag = plantStatus;

  onColumnsChange(cols: IColumnDef[]): void {
    this.selectedColumns = cols;
    try {
      localStorage.setItem(COLUMNS_KEY, JSON.stringify(cols.map(c => c.field)));
    } catch {
      // storage non disponibile: vale solo per questa sessione
    }
  }
  readonly typeLabel = PLANT_TYPE_LABEL;
  readonly typeIcon = PLANT_TYPE_ICON;
  readonly statusLabel = PLANT_STATUS_LABEL;
  readonly positionLabel = POSITION_LABEL;

  dataSource = new MatTableDataSource<Plant>([]);
  loading = false;
  query = '';
  readonly filterDefs = plantFilters();
  readonly signals = PLANT_SIGNALS;
  signal: ActiveSignal | null = null;
  signalChips: FilterChip[] = [];
  signalsToken = 0;
  private rows: Plant[] = [];
  filterValues: FilterValues = {};
  pageSize = readPageSize();

  ngOnInit(): void {
    this.dataSource.sortingDataAccessor = (p, column) => {
      switch (column) {
        case 'type': return PLANT_TYPE_LABEL[p.type];
        case 'asset': return this.assetsText(p).toLowerCase();
        case 'position': return p.position_quality;
        case 'inspection': return p.inspection_status ?? '';
        case 'utilities': return p.utilities?.length ?? 0;
        case 'status': return PLANT_STATUS_LABEL[p.status];
        default: return String((p as unknown as Record<string, unknown>)[column] ?? '').toLowerCase();
      }
    };
    this.dataSource.sortData = listSortData<Plant>((p, column) => this.dataSource.sortingDataAccessor(p, column));
    this.dataSource.filterPredicate = (p, q) => {
      if (!q) return true;
      const haystack = [p.code, p.name, p.address, p.toponym, ...(p.assets ?? []).flatMap(a => [a.asset_name, a.associated_building]),
        ...(p.utilities ?? []).map(u => u.utility_id), p.notes].join(' ').toLowerCase();
      return haystack.includes(q);
    };
    // Link dalla dashboard: ?type=, ?inspection=, ?position= valorizzano i filtri.
    this.filterValues = fromQueryParams(this.filterDefs, this.route.snapshot.queryParams);
    this.reload();
    const selectedId = Number(this.route.snapshot.queryParamMap.get('selectedId'));
    if (selectedId) this.openDialog(undefined, selectedId);
  }

  ngAfterViewInit(): void {
    this.dataSource.sort = this.sort;
    this.sort.sortChange.subscribe(sort => saveSort('Impianti', sort));
    this.dataSource.paginator = this.paginator;
  }

  asPlant(p: Plant): Plant {
    return p;
  }

  inspectionText(p: Plant): string {
    return p.inspection_status ? INSPECTION_LABEL[p.inspection_status] : '';
  }

  utilitiesText(p: Plant): string {
    return (p.utilities ?? []).map(u => u.utility_id).join(', ');
  }

  typeCounts(): {type: PlantType; count: number}[] {
    const counts = new Map<PlantType, number>();
    for (const p of this.dataSource.filteredData) counts.set(p.type, (counts.get(p.type) ?? 0) + 1);
    return [...counts.entries()].map(([type, count]) => ({type, count})).sort((a, b) => b.count - a.count);
  }

  applyFilter(): void {
    this.dataSource.filter = this.query.trim().toLowerCase();
    this.paginator?.firstPage();
  }

  assetsText(p: Plant): string {
    return (p.assets ?? []).map(a => a.asset_name).join(', ');
  }

  openAsset(assetId: number): void {
    this.router.navigate(['/building'], {queryParams: {selectedId: assetId}});
  }

  openDialog(item?: Plant, plantId?: number): void {
    this.lastOpenedId = item?.id ?? plantId ?? null;
    openSheet<PlantEditDialogComponent, PlantEditDialogData, Plant | null>(this.dialog, PlantEditDialogComponent, {
      plantId: item?.id ?? plantId ?? null,
    }).afterClosed().subscribe(saved => {
      if (saved) {
        this.toast.add({severity: 'success', summary: 'Impianto salvato'});
        this.reload();
        this.signalsToken++;
      }
    });
  }

  remove(p: Plant): void {
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      width: '350px',
      data: {title: 'Elimina impianto', message: `Eliminare l'impianto "${p.code} — ${p.name}"?`, confirmLabel: 'Elimina', danger: true},
    }).afterClosed().subscribe(confirmed => {
      if (!confirmed) return;
      this.service.delete(p.id).subscribe({
        next: () => {
          this.reload();
          this.signalsToken++;
        },
        error: err => console.error('Errore eliminazione impianto:', err),
      });
    });
  }

  exportCsv(): void {
    const header = ['Codice', 'Tipo', 'Nome', 'Immobili', 'Indirizzo', 'Utenze', 'Posizione', 'Verifiche', 'Stato', 'Note'];
    const rows = this.dataSource.filteredData.map(p => [
      p.code, PLANT_TYPE_LABEL[p.type], p.name, this.assetsText(p),
      [p.address, p.civic_number].filter(Boolean).join(' '), this.utilitiesText(p),
      POSITION_LABEL[p.position_quality], this.inspectionText(p), PLANT_STATUS_LABEL[p.status], p.notes ?? '',
    ]);
    const csv = '﻿' + [header, ...rows]
      .map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';'))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8;'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = `impianti_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  onFilters(values: FilterValues): void {
    this.filterValues = values;
    this.reload();
  }

  onPage(e: PageEvent): void {
    if (e.pageSize === this.pageSize) return;
    this.pageSize = e.pageSize;
    try {
      localStorage.setItem(PAGE_SIZE_KEY, String(e.pageSize));
    } catch {
      // storage non disponibile: vale solo per questa sessione
    }
  }

  // Segnalazione scelta nel pannello: filtro lato client sugli id.
  setSignal(s: ActiveSignal | null): void {
    this.signal = s;
    this.signalChips = s ? [{key: 'signal', text: `Segnalazione: ${s.label}`}] : [];
    this.showRows();
  }

  private showRows(): void {
    const ids = this.signal?.ids;
    this.dataSource.data = ids ? this.rows.filter(p => ids.has(p.id)) : this.rows;
    this.applyFilter();
  }

  reload(): void {
    this.loading = true;
    this.service.list(toSearchParams(this.filterDefs, this.filterValues) as PlantFilters).subscribe({
      next: rows => {
        this.rows = rows;
        this.showRows();
        this.loading = false;
      },
      error: err => {
        this.loading = false;
        console.error('Errore caricamento impianti:', err);
      },
    });
  }
}
