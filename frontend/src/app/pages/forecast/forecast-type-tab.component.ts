import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, Output} from '@angular/core';
import {MatTabsModule} from '@angular/material/tabs';
import {ToastService} from '../../core/services/toast.service';
import type {TypeView} from './forecast.model';
import {ForecastService} from './forecast.service';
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
        <app-forecast-year-next [view]="view" [canEdit]="canEdit" (changed)="changed.emit()"
                                (feeIncrease)="saveFeeIncrease($event)"></app-forecast-year-next>
      </mat-tab>
    </mat-tab-group>
  `,
})
export class ForecastTypeTabComponent {
  private service = inject(ForecastService);
  private toast = inject(ToastService);

  @Input({required: true}) view!: TypeView;
  @Input() canEdit = false;
  // Parametri salvati: la pagina aggiorna vista e riepilogo.
  @Output() viewChange = new EventEmitter<TypeView>();
  // Una scheda modificata: la pagina fa ricalcolare.
  @Output() changed = new EventEmitter<void>();

  // Scheda aperta: resta la stessa cambiando tipo.
  year = 0;

  // Aumento del canone in riga: il canone a mano resta quello che c'è.
  saveFeeIncrease(e: {chapter_id: number; pct: number | null}): void {
    const fee = this.view.current.rows.find(r => r.chapter_id === e.chapter_id)?.fee;
    if (e.pct !== null && (!Number.isFinite(e.pct) || e.pct < -100 || e.pct > 1000)) {
      this.toast.add({severity: 'warn', summary: 'Aumento non valido', detail: 'Inserisci una percentuale tra −100 e 1000.'});
      return;
    }
    this.service.setChapterSetting(e.chapter_id, {fee_annual: fee?.manual ? fee.annual : null, fee_increase_pct: e.pct})
      .subscribe({
        next: v => this.viewChange.emit(v),
        error: err => {
          const message = err?.error?.message;
          this.toast.add({severity: 'error', summary: 'Aumento non salvato',
            detail: Array.isArray(message) ? message.join(' ') : (message ?? '')});
        },
      });
  }
}
