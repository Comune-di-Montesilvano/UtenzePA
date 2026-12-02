import {Component, ChangeDetectionStrategy, inject, ViewChild} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {Observable} from 'rxjs';
import {ActivatedRoute} from '@angular/router';
import type {FilterValues} from '../../core/components/list/filter-def';
import {InvoicesService} from './invoices.service';
import {DataTableInvoicesComponent} from './data-table-invoices.component';
import {ListFiltersComponent} from '../../core/components/list/list-filters.component';
import {invoiceFilters, INVOICE_SIGNALS} from './invoices-filters';
import {ListSignalsComponent} from '../../core/components/list/list-signals.component';
import {AbstractComponent} from '../../core/components/abstract.component';
import {Invoice} from './entity/invoice.entity';

@Component({
  selector: 'app-invoices',
  standalone: true,
  imports: [NgTemplateOutlet, DataTableInvoicesComponent, ListFiltersComponent, ListSignalsComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './invoices.component.html'
})
export class InvoicesComponent extends AbstractComponent<Invoice> {

  constructor(protected override service: InvoicesService) {
    super();
  }

  override filterDefs = invoiceFilters();
  readonly signals = INVOICE_SIGNALS;
  private route = inject(ActivatedRoute);
  @ViewChild('dataTable') dataTable?: DataTableInvoicesComponent;

  override ngOnInit(): void {
    this.initFromRoute(this.route, item => this.dataTable?.openEditDialog(item));
  }

  protected override fetch(filters: Record<string, unknown>): Observable<Invoice[]> {
    return this.service.list(filters);
  }

  // Con le date impostate l'anno non vale più: si toglie anche il suo chip.
  override onFiltersChange(values: FilterValues): void {
    const range = values['invoice_date_range'] as unknown[] | undefined;
    const next = range?.some(Boolean) && values['year'] ? {...values, year: null} : values;
    super.onFiltersChange(next);
  }

  // "Anno" e "Data fattura" sono filtri della UI: l'API vuole invoice_date_from/to.
  // Le date esplicite vincono sull'anno.
  protected override mapSearchParams(p: Record<string, unknown>): Record<string, unknown> {
    const {year, invoice_date_range, ...rest} = p as {year?: number; invoice_date_range?: string[]} & Record<string, unknown>;
    const [from, to] = invoice_date_range ?? [];
    if (from || to) {
      if (from) rest['invoice_date_from'] = from;
      if (to) rest['invoice_date_to'] = to;
    } else if (year) {
      rest['invoice_date_from'] = `${year}-01-01`;
      rest['invoice_date_to'] = `${year}-12-31`;
    }
    return rest;
  }

  protected override getEntityIdentifier(entity: Invoice): string {
    return entity.invoice_id;
  }

  protected override entityLabel(): string {
    return 'Fattura';
  }
}
