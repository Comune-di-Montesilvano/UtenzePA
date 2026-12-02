import {noCigLabel} from '../contracts/contract-kind';
import {Component, Inject, OnInit, ChangeDetectionStrategy} from '@angular/core';
import {CommonModule} from '@angular/common';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {UtilityService} from '../utilities/utility.service';
import {Router} from '@angular/router';
import {Utility} from '../utilities/entity/utility.entity';
import {partyName} from '../../core/helpers/party-name.helper';
import {AnomaliesCardComponent} from './anomalies-card.component';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import type {StatusInfo} from '../../core/helpers/entity-status';
import {RealEstateContractsCardComponent} from './real-estate-contracts-card.component';
import {PlantInspectionsCardComponent} from './plant-inspections-card.component';
import {ContractsService} from '../contracts/contract.service';
import {Contract} from '../contracts/entity/contract.entity';
import {forkJoin, of} from 'rxjs';
import {DashboardAlertRowComponent} from './dashboard-alert-row.component';
import {uncoveredUtilityIds} from './expiring-contracts';
import {EntityNavigatorService} from '../../core/services/entity-navigator.service';


@Component({
             selector: 'app-dashboard',
             standalone: true,
             imports: [CommonModule, MatButtonModule, MatIconModule, AnomaliesCardComponent, RealEstateContractsCardComponent, PlantInspectionsCardComponent, StatusBadgeComponent, DashboardAlertRowComponent],
             templateUrl: './dashboard.component.html',
             changeDetection: ChangeDetectionStrategy.Eager,
             styleUrls: ['./dashboard.component.css']
           })
export class DashboardComponent implements OnInit {
  readonly noCigLabel = noCigLabel;
  readonly partyName = partyName;

  today: Date = new Date();
  // Contratti in scadenza: è il contratto che scade, le utenze sono solo
  // quelle che copre. Esclusi quelli le cui utenze passano tutte a un
  // contratto successivo (anche in bozza); uncovered = utenze senza successore.
  expiringContracts: {contract: Contract; days: number; uncovered: number}[] = [];
  // Alert contratti in scadenza: finestra di 4 mesi di calendario.
  readonly expireMonths = 4;
  futureDate: Date | null = null;
  safeGuardedUtilitiesList: Utility[] = [];

  constructor(
    @Inject(UtilityService) private utilityService: UtilityService,
    private router: Router,
    private readonly contractsService: ContractsService,
    private readonly navigator: EntityNavigatorService,
  ) {
  }

  private isoDate(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  loadExpiringContracts(): void {
    this.futureDate = this.expiryWindowEnd();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    forkJoin({
      expiring: this.contractsService.search({
        supply_expiry_date_range: [this.isoDate(today), this.isoDate(this.futureDate)], draft: false, closed: false,
      } as never),
      open: this.contractsService.search({closed: false} as never),
    }).subscribe(({expiring, open}: {expiring: Contract[]; open: Contract[]}) => {
      this.expiringContracts = expiring
        .filter(c => c.supply_expiry_date)
        .map(c => {
          const expiry = new Date(c.supply_expiry_date as unknown as string);
          expiry.setHours(0, 0, 0, 0);
          const uncovered = uncoveredUtilityIds(c, open).length;
          return {contract: c, days: Math.round((expiry.getTime() - today.getTime()) / 86_400_000), uncovered};
        })
        .filter(x => x.days >= 0 && (x.uncovered > 0 || !(x.contract.utilities ?? []).length))
        .sort((a, b) => a.days - b.days);
    });
  }

  utilitiesPreview(contract: Contract): string {
    const codes = (contract.utilities ?? []).map(u => u.utility_id);
    return codes.length > 3 ? `${codes.slice(0, 3).join(', ')} e altre ${codes.length - 3}` : codes.join(', ');
  }

  readonly safeguardItems = () => of(this.safeGuardedUtilitiesList.map(u => ({
    id: u.id as number, label: u.utility_id ?? `#${u.id}`, sub: u.consipAgreement?.name ?? u.utilityType?.name ?? null,
  })));

  openUtility(id: number): void {
    this.navigator.openUtility(id).subscribe(saved => {
      if (saved) this.utilityService.getSafeGuardedUtilities().subscribe(list => this.safeGuardedUtilitiesList = list);
    });
  }

  // Scheda sopra la dashboard: si resta qui; dopo un salvataggio si ricalcola.
  openContract(id: number): void {
    this.navigator.openSupplyContract(id).subscribe(saved => {
      if (saved) this.loadExpiringContracts();
    });
  }




  ngOnInit() {

    this.loadExpiringContracts();
    this.utilityService.getSafeGuardedUtilities().subscribe(utilities => this.safeGuardedUtilitiesList = utilities);
  }

  private expiryWindowEnd(): Date {
    const end = new Date();
    end.setMonth(end.getMonth() + this.expireMonths);
    return end;
  }

  // Giorni alla scadenza: rosso entro 30, arancione entro 60.
  daysTag(days: number): StatusInfo {
    const tone = days <= 30 ? 'danger' : days <= 60 ? 'warn' : 'info';
    return {tone, label: days === 1 ? '1 giorno' : `${days} giorni`, icon: 'schedule'};
  }

  navigateToSafeguard() {
    this.router.navigate(['/utilities'], {queryParams: {safeguard: true}});
  }

  navigateToExpiringContracts(): void {
    const today = new Date();
    this.router.navigate(['/contracts'], {
      queryParams: {supply_expiry_date_range: [this.isoDate(today), this.isoDate(this.expiryWindowEnd())].join(',')},
    });
  }

}
