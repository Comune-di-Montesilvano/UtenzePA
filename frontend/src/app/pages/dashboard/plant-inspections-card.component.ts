import {ChangeDetectionStrategy, Component, inject, OnInit, QueryList, ViewChildren} from '@angular/core';
import {Router} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {map, Observable} from 'rxjs';
import {PlantService} from '../plants/plant.service';
import {PlantSummary} from '../plants/plant.model';
import {EntityNavigatorService} from '../../core/services/entity-navigator.service';
import {AlertItem, DashboardAlertRowComponent} from './dashboard-alert-row.component';

type InspectionAlert = 'overdue' | 'due_soon';

@Component({
  selector: 'app-plant-inspections-card',
  standalone: true,
  imports: [MatIconModule, DashboardAlertRowComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <section class="dz-card">
      <h3 class="dz-title"><mat-icon aria-hidden="true">fact_check</mat-icon>Verifiche impianti</h3>
      @if (s) {
        <app-dashboard-alert-row [count]="s.inspections_overdue" label="impianti con verifiche scadute"
                                 [loader]="loaders.overdue" (item)="openPlant($event)" (view)="view('overdue')"
                                 viewLabel="Apri l'elenco impianti"></app-dashboard-alert-row>
        <app-dashboard-alert-row [count]="s.inspections_due_soon" [warn]="true" label="impianti con verifiche in scadenza entro 60 giorni"
                                 [loader]="loaders.due_soon" (item)="openPlant($event)" (view)="view('due_soon')"
                                 viewLabel="Apri l'elenco impianti"></app-dashboard-alert-row>
      }
    </section>
  `,
})
export class PlantInspectionsCardComponent implements OnInit {
  private service = inject(PlantService);
  private router = inject(Router);
  private navigator = inject(EntityNavigatorService);
  @ViewChildren(DashboardAlertRowComponent) rows!: QueryList<DashboardAlertRowComponent>;

  s: PlantSummary | null = null;
  // Funzioni stabili per riga: il binding non cambia a ogni giro di change detection.
  readonly loaders: Record<InspectionAlert, () => Observable<AlertItem[]>> = {
    overdue: () => this.items('overdue'),
    due_soon: () => this.items('due_soon'),
  };

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.service.summary().subscribe({
      next: s => this.s = s,
      error: err => console.error('Errore riepilogo impianti:', err),
    });
  }

  private items(inspection: InspectionAlert): Observable<AlertItem[]> {
    return this.service.list({inspection}).pipe(
      map(list => list.map((p): AlertItem => ({id: p.id, label: p.name, sub: p.assets?.[0]?.asset_name ?? null}))),
    );
  }

  openPlant(id: number): void {
    this.navigator.openPlant(id).subscribe(() => {
      this.load();
      this.rows?.forEach(r => r.reset());
    });
  }

  view(inspection: InspectionAlert): void {
    this.router.navigate(['/plants'], {queryParams: {inspection}});
  }
}
