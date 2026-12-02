import {ChangeDetectionStrategy, Component, inject, OnInit, QueryList, ViewChildren} from '@angular/core';
import {Router} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {map, Observable} from 'rxjs';
import {UtilizerGrantService} from '../utilizer-grant/utilizer-grant.service';
import {ContractAlert, ContractSummary} from '../utilizer-grant/real-estate-contract.model';
import {UtilizerGrant} from '../utilizer-grant/entity/utilizer-grant.entity';
import {EntityNavigatorService} from '../../core/services/entity-navigator.service';
import {partyName} from '../../core/helpers/party-name.helper';
import {AlertItem, DashboardAlertRowComponent} from './dashboard-alert-row.component';

const dateIt = (iso?: string | null): string => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

@Component({
  selector: 'app-real-estate-contracts-card',
  standalone: true,
  imports: [MatIconModule, DashboardAlertRowComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <section class="dz-card">
      <h3 class="dz-title"><mat-icon aria-hidden="true">real_estate_agent</mat-icon>Contratti immobiliari</h3>
      @if (s) {
        @for (a of alerts; track a.key) {
          <app-dashboard-alert-row [count]="s[a.count]" [label]="a.label" [warn]="!!a.warn"
                                   [loader]="loaders[a.key]" (item)="openGrant($event)" (view)="view(a.key)"
                                   viewLabel="Apri l'elenco contratti immobiliari"></app-dashboard-alert-row>
        }
      }
    </section>
  `,
})
export class RealEstateContractsCardComponent implements OnInit {
  private service = inject(UtilizerGrantService);
  private router = inject(Router);
  private navigator = inject(EntityNavigatorService);
  @ViewChildren(DashboardAlertRowComponent) rows!: QueryList<DashboardAlertRowComponent>;

  readonly alerts: {key: ContractAlert; count: keyof ContractSummary; label: string; warn?: boolean}[] = [
    {key: 'notice', count: 'notice', label: 'disdette da inviare entro 60 giorni'},
    {key: 'expired_active', count: 'expired_active', label: 'contratti scaduti ancora attivi'},
    {key: 'expiring', count: 'expiring', label: 'contratti in scadenza entro 4 mesi', warn: true},
  ];
  readonly loaders = Object.fromEntries(this.alerts.map(a => [a.key, () => this.items(a.key)])) as Record<string, () => Observable<AlertItem[]>>;
  s: ContractSummary | null = null;

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.service.summary().subscribe({
      next: s => this.s = s,
      error: err => console.error('Errore riepilogo contratti immobiliari:', err),
    });
  }

  private items(alert: ContractAlert): Observable<AlertItem[]> {
    return this.service.search({alert} as never).pipe(
      map((list: UtilizerGrant[]) => list.map((g): AlertItem => {
        const parties = (g.parties ?? []).map(p => partyName(p)).filter(Boolean).join(', ');
        const end = dateIt(g.end_date);
        return {
          id: g.id as number,
          label: g.subject || parties || `Contratto #${g.id}`,
          sub: [g.subject ? parties : '', end ? `fine ${end}` : ''].filter(Boolean).join(' · ') || null,
        };
      })),
    );
  }

  openGrant(id: number): void {
    this.navigator.openGrant(id).subscribe(() => {
      this.load();
      this.rows?.forEach(r => r.reset());
    });
  }

  view(alert: ContractAlert): void {
    this.router.navigate(['/utilizer-grant'], {queryParams: {alert}});
  }
}
