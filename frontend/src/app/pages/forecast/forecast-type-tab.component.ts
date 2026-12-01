import {ChangeDetectionStrategy, Component, EventEmitter, Input, Output} from '@angular/core';
import {MatTabsModule} from '@angular/material/tabs';
import type {TypeView} from './forecast.model';
import {ForecastYearCurrentComponent} from './forecast-year-current.component';
import {ForecastYearNextComponent} from './forecast-year-next.component';

// Un tipo di utenza della pagina Fabbisogno: due schede, l'anno in corso
// (bastano i soldi fino al 31/12?) e l'anno prossimo (basta lo stanziato?).
@Component({
  selector: 'app-forecast-type-tab',
  standalone: true,
  imports: [MatTabsModule, ForecastYearCurrentComponent, ForecastYearNextComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <mat-tab-group [(selectedIndex)]="year" animationDuration="0ms" aria-label="Anno">
      <mat-tab [label]="view.year + ' · quest’anno'" [aria-label]="view.year + ' · quest’anno'">
        <app-forecast-year-current [view]="view" (changed)="changed.emit()"></app-forecast-year-current>
      </mat-tab>
      <mat-tab [label]="view.year + 1 + ' · anno prossimo'" [aria-label]="view.year + 1 + ' · anno prossimo'">
        <app-forecast-year-next [view]="view" (changed)="changed.emit()"></app-forecast-year-next>
      </mat-tab>
    </mat-tab-group>
  `,
})
export class ForecastTypeTabComponent {
  @Input({required: true}) view!: TypeView;
  // Una scheda modificata: la pagina fa ricalcolare.
  @Output() changed = new EventEmitter<void>();

  // Scheda aperta: resta la stessa cambiando tipo.
  year = 0;
}
