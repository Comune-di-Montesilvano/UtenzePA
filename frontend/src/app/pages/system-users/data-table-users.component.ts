import {Component, Type, ChangeDetectionStrategy, TemplateRef, ViewChild} from '@angular/core';
import {userStatus} from '../../core/helpers/entity-status';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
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
import {SystemUser} from './entity/system-user.entity';
import {ListToolbarComponent} from '../../core/components/list/list-toolbar.component';
import {AbstractDataTableComponent} from '../../core/components/abstract-data-table.component';
import {SystemUserEditDialogComponent} from './system-user-edit-dialog.component';
import {ConfirmDialogComponent} from '../../core/components/confirm-dialog.component';

@Component({
  selector: 'app-data-table-users',
  standalone: true,
  imports: [StatusBadgeComponent, ListRowDirective, RowMenuComponent, ListToolbarComponent, 
    DatePipe,
    MatTableModule,
    MatSortModule,
    MatPaginatorModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressBarModule
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './data-table-users.component.html'
})
export class DataTableUsersComponent extends AbstractDataTableComponent<SystemUser> {
  @ViewChild('toolbar', {static: true}) toolbarTpl!: TemplateRef<unknown>;
  readonly userTag = userStatus;

  displayedColumns = ['lastName', 'email', 'role', 'status', 'lastLogin', 'create_date', 'actions'];

  constructor(screen: ScreenSizeService) {
    super(screen);
  }

  override itemInstance(): SystemUser {
    return SystemUser.create({role: 'Operatore', status: 'Attivo'});
  }

  override editDialogComponent(): Type<unknown> {
    return SystemUserEditDialogComponent;
  }

  protected override entityLabel(): string {
    return 'utente';
  }

  override openDeleteDialog(entity: SystemUser): void {
    this.dialog.open(ConfirmDialogComponent, {
      width: '350px',
      data: {
        title: 'Elimina utente',
        message: `Vuoi eliminare ${entity.firstName} ${entity.lastName}?`,
        confirmLabel: 'Elimina',
        danger: true
      }
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.onDelete.emit(entity);
    });
  }
}
