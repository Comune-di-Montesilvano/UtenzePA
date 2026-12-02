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

@Component({
  selector: 'app-consip-agreement',
  standalone: true,
  imports: [NgTemplateOutlet, 
    DataTableConsipAgreementComponent,
    ListFiltersComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './consip-agreement.component.html',
  styles: [`
    .agreement-advice {
      margin: 12px 0 16px;
      padding: 12px 16px;
      border: 1px solid var(--app-border);
      border-left: 4px solid var(--tone-ok-fg);
      border-radius: 8px;
      background: var(--app-surface);
    }
    .agreement-advice h2 { margin: 0 0 6px; font-size: 1rem; font-weight: 600; }
    .agreement-advice ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
    .agreement-advice a { color: inherit; text-decoration: underline; }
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
