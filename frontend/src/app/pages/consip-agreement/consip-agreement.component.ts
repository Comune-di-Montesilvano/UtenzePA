import {Component, ChangeDetectionStrategy, inject} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {ActivatedRoute} from '@angular/router';
import {DataTableConsipAgreementComponent} from './data-table-consip-agreement.component';
import {ListFiltersComponent} from '../../core/components/list/list-filters.component';
import {consipAgreementFilters} from './consip-agreement-filters';
import {ConsipAgreementService} from './consip-agreement.service';
import {AbstractComponent} from '../../core/components/abstract.component';
import {ConsipAgreement} from './entity/consip-agreement.entity';
import {Observable} from 'rxjs';
import {RecommendationLine, recommendationLines} from './agreement-status';
import {EntityNavigatorService} from '../../core/services/entity-navigator.service';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';

@Component({
  selector: 'app-consip-agreement',
  standalone: true,
  imports: [NgTemplateOutlet, MatIconModule, MatTooltipModule,
    DataTableConsipAgreementComponent,
    ListFiltersComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './consip-agreement.component.html',
  styles: [`
    .agreement-advice {
      display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px;
      margin: 4px 0 10px; font-size: 0.85rem;
    }
    .aa-title { display: inline-flex; align-items: center; gap: 4px; color: var(--app-muted); font-weight: 600; }
    .aa-title mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--tone-ok-fg); }
    .aa-item {
      display: inline-flex; align-items: baseline; gap: 6px; padding: 3px 10px;
      border: 1px solid var(--app-border); border-radius: 999px; background: var(--app-surface);
    }
    .aa-kind { font-weight: 600; }
    .aa-item a { color: var(--app-link); text-decoration: none; }
    .aa-item a:hover { text-decoration: underline; }
    .aa-none { color: var(--tone-warn-fg); }
    .aa-next { color: var(--app-muted); }
    .aa-next-link { opacity: 0.8; }
  `],
})
export class ConsipAgreementComponent extends AbstractComponent<ConsipAgreement> {

  constructor(protected override service: ConsipAgreementService) {
    super();
    this.qsearchFields = ['name', 'description', 'cig_master'];
  }

  override filterDefs = consipAgreementFilters();
  private route = inject(ActivatedRoute);
  private navigator = inject(EntityNavigatorService);

  // Riquadro «Per un'utenza nuova»: ricaricato con l'elenco (dopo ogni salvataggio).
  recommended: RecommendationLine[] = [];

  protected override fetch(filters: Record<string, unknown>): Observable<ConsipAgreement[]> {
    (this.service as ConsipAgreementService).recommended().subscribe({
      next: list => this.recommended = recommendationLines(list),
      error: err => console.error('Errore nel caricamento delle convenzioni consigliate:', err),
    });
    return super.fetch(filters);
  }

  openAgreement(id: number | null): void {
    if (id === null) return;
    this.navigator.openConsipAgreement(id).subscribe(saved => {
      if (saved) this.onRefresh();
    });
  }

  override ngOnInit(): void {
    this.initFromRoute(this.route);
  }

  protected override entityLabel(): string {
    return 'Convenzione';
  }

  protected override getEntityIdentifier(entity: ConsipAgreement): string {
    return `${entity.name}`;
  }

  protected override entityToPayload(entity: ConsipAgreement): Partial<ConsipAgreement> {
    return {...ConsipAgreement.toPayload(entity), created_by_user_id: this.userId, updated_by_user_id: this.userId};
  }
}
