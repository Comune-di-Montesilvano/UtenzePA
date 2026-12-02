import {Component, ChangeDetectionStrategy} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {SystemUsersService} from './system-users.service';
import {DataTableUsersComponent} from './data-table-users.component';
import {ListFiltersComponent} from '../../core/components/list/list-filters.component';
import {systemUserFilters} from './system-users-filters';
import {SystemUser} from './entity/system-user.entity';
import {AbstractComponent} from '../../core/components/abstract.component';

@Component({
  selector: 'app-systemUsers',
  standalone: true,
  imports: [NgTemplateOutlet, 
    DataTableUsersComponent,
    ListFiltersComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './system-users.component.html'
})
export class SystemUsersComponent extends AbstractComponent<SystemUser> {

  override filterDefs = systemUserFilters();

  constructor(protected override service: SystemUsersService) {
    super();
  }

  protected override getEntityIdentifier(entity: SystemUser): string {
    return `${entity.firstName} ${entity.lastName}`;
  }

  // Password iniziale mai comunicata (accesso con LDAP o dopo il reset via OTP), ma valida per il
  // login locale: casuale crittografica e lunga. 64 caratteri = nessuna distorsione con il modulo.
  private generateRandomPassword(length = 32): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  }

  override onCreate(entity: SystemUser) {
    const payload = {
      ...entity,
      password: this.generateRandomPassword(),
      created_by_user_id: this.userId,
    };
    this.service.create(payload).subscribe({
      next: (user: SystemUser) => {
        this.list.push(user);
        this.messageService.add({
          key: 'global',
          severity: 'success',
          summary: 'Utente creato',
          detail: `${user.firstName} ${user.lastName}`,
        });
        this.loadAll();
      },
      error: (err: any) => this.handleError(err, 'Errore generico nella creazione utente'),
    });
  }
}
