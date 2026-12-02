import {ChangeDetectionStrategy, Component, EventEmitter, Input, Output} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatMenuModule} from '@angular/material/menu';
import {HasRoleDirective} from '../../directives/has-role.directive';

// Menu ⋮ in fondo alla riga di un elenco: Apri, Elimina o Ripristina.
// Visibile solo a chi può eliminare (roles, default Admin e Operatore); l'apertura della
// scheda resta il clic sulla riga per tutti.
@Component({
  selector: 'app-row-menu',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatMenuModule, HasRoleDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <button mat-icon-button type="button" [matMenuTriggerFor]="menu" aria-label="Altre azioni"
            [appHasRole]="roles">
      <mat-icon>more_vert</mat-icon>
    </button>
    <mat-menu #menu="matMenu" xPosition="before">
      <button mat-menu-item type="button" (click)="open.emit()"><mat-icon>open_in_new</mat-icon><span>Apri</span></button>
      @if (canDelete) {
        @if (deleted) {
          <button mat-menu-item type="button" (click)="restore.emit()"><mat-icon>restore</mat-icon><span>Ripristina</span></button>
        } @else {
          <button mat-menu-item type="button" (click)="remove.emit()"><mat-icon>delete</mat-icon><span>Elimina</span></button>
        }
      }
    </mat-menu>
  `,
})
export class RowMenuComponent {
  @Input() deleted = false;
  // Ruoli che vedono il menu (chi può eliminare): utenti = solo Admin.
  @Input() roles: string[] = ['Admin', 'Operatore'];
  // Falso quando l'elemento non si può eliminare né ripristinare (es. dati della contabilità).
  @Input() canDelete = true;
  @Output() open = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();
  @Output() restore = new EventEmitter<void>();
}
