import {ChangeDetectionStrategy, Component, Type, TemplateRef, ViewChild} from '@angular/core';
import {deletedStatus} from '../../core/helpers/entity-status';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import {RowMenuComponent} from '../../core/components/list/row-menu.component';
import {ListRowDirective} from '../../core/components/list/list-row.directive';
import {MatTableModule} from '@angular/material/table';
import {MatSortModule} from '@angular/material/sort';
import {MatPaginatorModule} from '@angular/material/paginator';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {ScreenSizeService} from '../../services/screen-size.service';
import {ListToolbarComponent} from '../../core/components/list/list-toolbar.component';
import {AbstractDataTableComponent} from '../../core/components/abstract-data-table.component';
import {ConfirmDialogComponent} from '../../core/components/confirm-dialog.component';
import {ICON_FALLBACK} from '../../core/helpers/material-icons';
import {AssetFunction} from './entity/asset-function.entity';
import {AssetFunctionEditDialogComponent} from './asset-function-edit-dialog.component';
import {MEF_BUILDING_TYPE_LABEL} from '../assets/mef-domains';

@Component({
  selector: 'app-data-table-asset-function',
  standalone: true,
  imports: [StatusBadgeComponent, ListRowDirective, RowMenuComponent, ListToolbarComponent, 
    MatTableModule, MatSortModule, MatPaginatorModule, MatButtonModule, MatIconModule,
    MatTooltipModule, MatProgressBarModule
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './data-table-asset-function.component.html'
})
export class DataTableAssetFunctionComponent extends AbstractDataTableComponent<AssetFunction> {
  @ViewChild('toolbar', {static: true}) toolbarTpl!: TemplateRef<unknown>;
  readonly deletedTag = deletedStatus();
  displayedColumns = ['icon', 'name', 'mef_building_type', 'actions'];
  iconFallback = ICON_FALLBACK;
  buildingTypeLabel = MEF_BUILDING_TYPE_LABEL as Record<string, string>;

  constructor(screen: ScreenSizeService) {
    super(screen);
  }

  override itemInstance(): AssetFunction {
    return AssetFunction.create();
  }

  override editDialogComponent(): Type<unknown> {
    return AssetFunctionEditDialogComponent;
  }

  protected override entityLabel(): string {
    return 'funzione immobile';
  }

  override openDeleteDialog(entity: AssetFunction): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Elimina funzione',
        message: `Eliminare la funzione immobile ${entity.name}?`,
        confirmLabel: 'Elimina',
        danger: true
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onDelete.emit(entity);
    });
  }

  override restoreItem(entity: AssetFunction): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {title: 'Ripristina funzione', message: `Riattiva la funzione ${entity.name}?`, confirmLabel: 'Ripristina'}
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onRestore.emit(entity);
    });
  }

  protected override sheetRoute(): string {
    return '/asset-function';
  }
}
