import {ChangeDetectionStrategy, Component, EventEmitter, Input, Output} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatMenuModule} from '@angular/material/menu';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatTooltipModule} from '@angular/material/tooltip';
import {HasRoleDirective} from '../../directives/has-role.directive';
import type {IColumnDef} from '../../interfaces/column-def.interface';

// "Elenco (N)" a sinistra; Colonne, Esporta CSV, + Nuovo a destra, sempre in quest'ordine.
@Component({
  selector: 'app-list-toolbar',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatMenuModule, MatCheckboxModule, MatTooltipModule, HasRoleDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="lt" [class.lt-inline]="inline">
      @if (!inline) {
        <h3 class="lt-count">Elenco ({{ count }})</h3>
        <span style="flex: 1;"></span>
      }
      @if (columns) {
        <button mat-icon-button type="button" [matMenuTriggerFor]="colsMenu" matTooltip="Colonne" aria-label="Colonne"><mat-icon>view_column</mat-icon></button>
        <mat-menu #colsMenu="matMenu" class="lt-cols-menu">
          @for (col of columns; track col.field) {
            <div class="lt-col" (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()">
              <mat-checkbox [checked]="isSelected(col)" (change)="toggle(col, $event.checked)">{{ col.header }}</mat-checkbox>
            </div>
          }
          @if (defaultColumns) {
            <button mat-menu-item type="button" (click)="selectedColumnsChange.emit(defaultColumns)">
              <mat-icon>restart_alt</mat-icon><span>Ripristina predefinite</span>
            </button>
          }
        </mat-menu>
      }
      @if (exportable) {
        <button mat-icon-button type="button" (click)="export.emit()" matTooltip="Esporta CSV" aria-label="Esporta CSV"><mat-icon>download</mat-icon></button>
      }
      @if (createLabel) {
        <button mat-flat-button type="button" (click)="create.emit()" [appHasRole]="['Admin', 'Operatore']">
          <mat-icon>add</mat-icon> {{ createLabel }}
        </button>
      }
    </div>
  `,
  styles: [`
    .lt { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem; }
    .lt-count { margin: 0; font-size: 0.95rem; font-weight: 600; }
    // Nella barra dei filtri: solo i pulsanti, spinti a destra.
    .lt.lt-inline { margin: 0 0 0 auto; flex-wrap: nowrap; }
    .lt-col { padding: 0 12px; }
  `],
})
export class ListToolbarComponent {
  @Input() count = 0;
  // Dentro la barra dei filtri: niente «Elenco (N)», il totale è nel paginatore.
  @Input() inline = false;
  @Input() createLabel: string | null = null;
  @Input() exportable = false;
  @Input() columns: IColumnDef[] | null = null;
  @Input() selectedColumns: IColumnDef[] = [];
  // Colonne predefinite dell'elenco: abilita «Ripristina predefinite».
  @Input() defaultColumns: IColumnDef[] | null = null;
  @Input() compareColumns: (a: IColumnDef, b: IColumnDef) => boolean = (a, b) => a?.field === b?.field;
  @Output() create = new EventEmitter<void>();
  @Output() export = new EventEmitter<void>();
  @Output() selectedColumnsChange = new EventEmitter<IColumnDef[]>();

  isSelected(col: IColumnDef): boolean {
    return this.selectedColumns.some(c => this.compareColumns(c, col));
  }

  // Colonne nell'ordine dell'elenco completo; almeno una resta visibile.
  toggle(col: IColumnDef, checked: boolean): void {
    const next = (this.columns ?? []).filter(c => c === col ? checked : this.isSelected(c));
    if (next.length > 0) this.selectedColumnsChange.emit(next);
  }
}
