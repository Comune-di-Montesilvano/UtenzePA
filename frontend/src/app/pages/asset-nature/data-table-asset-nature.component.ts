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
import {AssetNature} from './entity/asset-nature.entity';
import {AssetNatureEditDialogComponent} from './asset-nature-edit-dialog.component';

@Component({
  selector: 'app-data-table-asset-nature',
  standalone: true,
  imports: [StatusBadgeComponent, ListRowDirective, RowMenuComponent, ListToolbarComponent, 
    MatTableModule, MatSortModule, MatPaginatorModule, MatButtonModule, MatIconModule,
    MatTooltipModule, MatProgressBarModule
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './data-table-asset-nature.component.html'
})
export class DataTableAssetNatureComponent extends AbstractDataTableComponent<AssetNature> {
  @ViewChild('toolbar', {static: true}) toolbarTpl!: TemplateRef<unknown>;
  readonly deletedTag = deletedStatus();
  displayedColumns = ['icon', 'name', 'functions', 'actions'];
  iconFallback = ICON_FALLBACK;

  constructor(screen: ScreenSizeService) {
    super(screen);
  }

  functionNames(item: AssetNature): string {
    return (item.functions ?? []).map(f => f.name).join(', ');
  }

  override itemInstance(): AssetNature {
    return AssetNature.create();
  }

  override editDialogComponent(): Type<unknown> {
    return AssetNatureEditDialogComponent;
  }

  protected override entityLabel(): string {
    return 'tipologia immobile';
  }

  override openDeleteDialog(entity: AssetNature): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Elimina tipologia',
        message: `Eliminare la tipologia immobile ${entity.name}?`,
        confirmLabel: 'Elimina',
        danger: true
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onDelete.emit(entity);
    });
  }

  override restoreItem(entity: AssetNature): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {title: 'Ripristina tipologia', message: `Riattiva la tipologia ${entity.name}?`, confirmLabel: 'Ripristina'}
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onRestore.emit(entity);
    });
  }
}
