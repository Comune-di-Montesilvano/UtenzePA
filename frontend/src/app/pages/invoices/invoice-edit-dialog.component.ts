import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {FormBuilder, ReactiveFormsModule, Validators} from '@angular/forms';
import {MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef} from '@angular/material/dialog';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatInputModule} from '@angular/material/input';
import {MatDatepickerModule} from '@angular/material/datepicker';
import {MatButtonModule} from '@angular/material/button';
import {MatTabsModule} from '@angular/material/tabs';
import {MatIconModule} from '@angular/material/icon';
import {catchError, debounceTime, of, Subject, switchMap} from 'rxjs';
import {plainToInstance} from 'class-transformer';
import {EditDialogData} from '../../core/components/abstract-data-table.component';
import {Invoice} from './entity/invoice.entity';
import {InvoiceLine} from './entity/invoice-line.model';
import {InvoiceCommitmentShare, invoiceCompetenceYear, toSharePayload} from './entity/invoice-commitment-share.model';
import {AuthService} from '../../services/auth.service';
import {EntityNavigatorService, nameFrom} from '../../core/services/entity-navigator.service';
import {FilterableSelectComponent} from '../../core/components/filterable-select.component';
import {ContractsService} from '../contracts/contract.service';
import {Contract} from '../contracts/entity/contract.entity';
import {TOption} from '../../core/types/option.interface';
import {partyName} from '../../core/helpers/party-name.helper';
import {ThirdPartiesService} from '../third-parties/third-parties.service';
import {PartyRole} from '../third-parties/third-party.model';
import {UtilityService} from '../utilities/utility.service';
import {CommitmentService} from '../commitments/commitment.service';
import {Commitment, competenceLabel} from '../commitments/commitment.model';
import {EntitySheetComponent} from '../../core/components/entity-sheet/entity-sheet.component';
import {TabLabelComponent} from '../../core/components/entity-sheet/tab-label.component';
import {StatusBadgeComponent} from '../../core/components/entity-sheet/status-badge.component';
import {ACCOUNTING_BADGE, CREDIT_NOTE_BADGE, isCreditNote} from '../../core/helpers/entity-status';
import {hasInvalid, isEditorRole, lastModifiedLabel} from '../../core/components/entity-sheet/sheet-utils';
import {ToastService} from '../../core/services/toast.service';
import {InvoiceLinesTabComponent} from './invoice-lines-tab.component';
import {InvoiceCommitmentsTabComponent} from './invoice-commitments-tab.component';
import {ChapterBudgetService} from '../budget-chapters/chapter-budget.service';
import {BudgetWarning} from '../budget-chapters/chapter-budget.model';
import {toIsoDate} from '../../core/helpers/date.helper';
import {sdiStatusBadge} from './sdi-status';
import {InvoicePayment, paymentNote, paymentStatusBadge} from './payment-status';
import {InvoicesService} from './invoices.service';
import {SdiDocumentDialogComponent, SdiDocumentDialogData} from './sdi-document-dialog.component';
import {formatEuro} from '../../core/helpers/number-format';

// Data 'AAAA-MM-GG' letta come giorno locale (new Date(v) = mezzanotte UTC).
const toLocalDate = (v: unknown): Date | null => {
  if (!v) return null;
  if (v instanceof Date) return v;
  const [y, m, d] = String(v).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

const toNumberOrNull = (v: unknown): number | null => (v === null || v === undefined || `${v}` === '' ? null : Number(v));

// Scheda fattura: testata nel Riepilogo, righe per utenza nel tab Righe.
@Component({
  selector: 'app-invoice-edit-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatDatepickerModule, MatButtonModule,
    MatTabsModule, MatIconModule, FilterableSelectComponent, EntitySheetComponent, TabLabelComponent, InvoiceLinesTabComponent,
    InvoiceCommitmentsTabComponent, StatusBadgeComponent, NgTemplateOutlet,
  ],
  styles: [`
    .budget-warning { display: flex; gap: 8px; align-items: center; padding: 8px 12px; border-radius: 6px; margin-top: 12px; }
  `],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './invoice-edit-dialog.component.html'
})
export class InvoiceEditDialogComponent implements OnInit {
  private fb = inject(FormBuilder);
  private dialogRef = inject(MatDialogRef<InvoiceEditDialogComponent, Invoice | undefined>);
  private authService = inject(AuthService);
  private navigator = inject(EntityNavigatorService);
  private contractsService = inject(ContractsService);
  private thirdPartiesService = inject(ThirdPartiesService);
  private utilityService = inject(UtilityService);
  private commitmentService = inject(CommitmentService);
  private toast = inject(ToastService);
  private budget = inject(ChapterBudgetService);
  private dialog = inject(MatDialog);
  private invoicesService = inject(InvoicesService);
  protected data = inject<EditDialogData<Invoice>>(MAT_DIALOG_DATA);

  // Capitoli che con questa fattura superano l'assestato: solo avviso, mai blocco.
  budgetWarnings: BudgetWarning[] = [];
  private budgetCheck$ = new Subject<void>();

  isNew = this.data.mode === 'create';
  readonly canEdit = isEditorRole(this.authService.getCurrentUser()?.role);
  readonly creditNoteBadge = CREDIT_NOTE_BADGE;
  readonly accountingBadge = ACCOUNTING_BADGE;
  readonly isCreditNote = isCreditNote;
  // Stato SDI e documenti dalla PEC: solo lettura, mai nel form.
  readonly sdiBadge = sdiStatusBadge(this.data.item.sdi_status, this.data.item.sdi_outcome_discarded);
  readonly hasSdiDocument = !this.isNew && !!this.data.item.sdi_identifier;
  // Pagamento dalla contabilità: solo lettura.
  readonly paymentBadge = paymentStatusBadge(this.data.item.payment_status, this.data.item.paid_on);
  readonly hasPayment = !this.isNew && !!this.data.item.payment_status;
  // Stati senza liquidazioni: al posto della tabella, il perché.
  readonly paymentNote = paymentNote(this.data.item.payment_status);
  payments: InvoicePayment[] = [];
  readonly lastModified = lastModifiedLabel(this.data.item.update_date, this.data.item.updated_by);

  private contracts: Contract[] = [];
  contractOptions: TOption[] = [];
  supplierOptions: TOption[] = [];
  utilityOptions: TOption[] = [];
  commitmentOptions: TOption[] = [];
  // Impegni del contratto (annualità per le quote a mano).
  commitments: Commitment[] = [];
  supplierLabel: string | null = partyName(this.data.item.supplier ?? this.data.item.contratto?.supplier) || null;
  lines: InvoiceLine[] = [...(this.data.item.lines ?? [])];
  // Quote d'impegno salvate e quelle modificate nel tab Impegni
  // (undefined = invariate e omesse nel payload, [] = torna automatico).
  readonly savedShares: InvoiceCommitmentShare[] = this.data.item.commitmentShares ?? [];
  editedShares: InvoiceCommitmentShare[] | undefined;
  sharesTouched = false;

  // Protocollo, imponibile, morosità e contratto facoltativi: le fatture
  // importate (es. ACA) hanno solo numero, data e totale documento.
  form = this.fb.group({
    invoice_id: [this.data.item.invoice_id ?? '', Validators.required],
    protocol_number: [this.data.item.protocol_number ?? ''],
    invoice_date: [toLocalDate(this.data.item.invoice_date), Validators.required],
    total_amount: [this.data.item.total_amount ?? null as number | null],
    net_amount_excl_vat: [this.data.item.net_amount_excl_vat ?? null as number | null],
    last_invoice_arrears: [this.data.item.last_invoice_arrears ?? 0 as number | null],
    contratto_id_fk: [this.data.item.contratto_id_fk ?? null as number | null],
    supplier_id_fk: [this.data.item.supplier_id_fk ?? null as number | null],
    notes_on_invoices: [this.data.item.notes_on_invoices ?? ''],
  });

  constructor() {
    // Lettore: form disabilitato anche a livello programmatico, non solo
    // nascondendo il Salva.
    if (!this.canEdit) this.form.disable();
    this.budgetCheck$.pipe(
      debounceTime(400),
      switchMap(() => {
        const date = this.form.controls.invoice_date.value as Date | null;
        // Senza righe conta solo una fattura con quote a mano (es. canoni).
        if (!date || (!this.lines.length && !this.manualShares().length)) return of([] as BudgetWarning[]);
        return this.budget.budgetCheck({
          invoice_id: this.isNew ? null : this.data.item.id,
          invoice_date: toIsoDate(date),
          lines: this.lines.map(l => ({
            utility_id_fk: l.utility_id_fk ?? null,
            amount: Number(l.amount) || 0,
            period_start: l.period_start ?? null,
            period_end: l.period_end ?? null,
          })),
          // Quote a mano (anche incomplete escluse); null = automatiche.
          commitment_shares: this.manualShares().length
            ? this.manualShares().filter(sh => !!sh.commitment_id_fk).map(sh => {
              const p = toSharePayload(sh);
              return {...p, amount: p.amount || 0};
            })
            : null,
        }).pipe(catchError(() => of([] as BudgetWarning[])));
      }),
    ).subscribe(w => this.budgetWarnings = w);
    this.form.controls.invoice_date.valueChanges.subscribe(() => this.checkBudget());
  }

  // Righe, importi, quote o data cambiati: si ricontrolla l'assestato.
  checkBudget(): void {
    this.budgetCheck$.next();
  }

  // Quote a mano in vigore: quelle del tab se modificate, altrimenti le salvate.
  private manualShares(): InvoiceCommitmentShare[] {
    if (this.editedShares !== undefined) return this.editedShares;
    return this.savedShares.filter(s => s.source === 'MANUAL');
  }

  // Prima quota a mano incompleta (senza impegno o importo), -1 se nessuna.
  sharesInvalid(): number {
    return (this.editedShares ?? []).findIndex(sh => !sh.commitment_id_fk || toNumberOrNull(sh.amount) === null || isNaN(Number(sh.amount)));
  }

  onSharesChange(shares: InvoiceCommitmentShare[] | undefined): void {
    this.editedShares = shares;
    this.checkBudget();
  }

  // Totale da ripartire tra le quote: totale documento, altrimenti somma delle righe.
  get sharesTotal(): number {
    const total = toNumberOrNull(this.form.controls.total_amount.value);
    if (total !== null && !isNaN(total)) return total;
    return Math.round(this.lines.reduce((t, l) => t + (Number(l.amount) || 0), 0) * 100) / 100;
  }

  // Competenza della fattura (gemella del backend): periodo delle righe, altrimenti data.
  get competence(): number | null {
    const date = this.form.controls.invoice_date.value as Date | null;
    return invoiceCompetenceYear(this.lines, date instanceof Date && !isNaN(date.getTime()) ? toIsoDate(date) : null);
  }

  // Quota automatica da ricalcolare al Salva: fattura nuova o contratto cambiato.
  get sharesStale(): boolean {
    return this.isNew || (this.form.controls.contratto_id_fk.value ?? null) !== (this.data.item.contratto_id_fk ?? null);
  }

  openSdiDocument(type: 'xml' | 'pdf'): void {
    this.dialog.open<SdiDocumentDialogComponent, SdiDocumentDialogData>(SdiDocumentDialogComponent, {
      width: '960px',
      maxWidth: '95vw',
      data: {
        invoiceId: this.data.item.id,
        type,
        title: `${type === 'xml' ? 'XML' : 'PDF'} della fattura ${this.data.item.invoice_id ?? ''}`,
      },
    });
  }

  eur(n: number): string {
    return formatEuro(n);
  }

  dayIt(iso: string | null): string {
    return iso ? (toLocalDate(iso)?.toLocaleDateString('it-IT') ?? '') : '';
  }

  ngOnInit(): void {
    if (this.hasPayment) this.invoicesService.payments(this.data.item.id).subscribe(p => this.payments = p);
    this.checkBudget();
    this.loadContracts();
    this.loadSuppliers();
    this.loadUtilities();
    this.loadCommitments(this.form.controls.contratto_id_fk.value);
    let previousContractId = this.form.controls.contratto_id_fk.value;
    this.form.controls.contratto_id_fk.valueChanges.subscribe(id => {
      const previous = this.contracts.find(c => c.id === previousContractId);
      const contract = this.contracts.find(c => c.id === id);
      previousContractId = id;
      // Il fornitore segue il contratto se era quello del vecchio o non c'era.
      const supplier = this.form.controls.supplier_id_fk;
      if (!supplier.value || supplier.value === previous?.supplier_id_fk) {
        supplier.setValue(contract?.supplier_id_fk ?? null);
        this.supplierLabel = partyName(contract?.supplier) || null;
      }
      this.loadCommitments(id, true);
    });
  }

  private loadContracts(after?: () => void): void {
    this.contractsService.search({deleted: false}).subscribe({
      next: data => {
        this.contracts = data;
        // Un ordine in bozza non riceve fatture.
        this.contractOptions = data
          .filter(c => !c.draft)
          .map(c => ({label: c.cig_contract || `Contratto senza CIG (id ${c.id})`, value: c.id, sublabel: partyName(c.supplier) || undefined}))
          .sort((a, b) => (a.label ?? '').localeCompare(b.label ?? ''));
        after?.();
      },
      error: err => console.error('Errore nel caricamento dei contratti:', err)
    });
  }

  // Il fornitore corrente resta tra le opzioni anche se non risulta fornitore
  // (es. persona appena creata dal "+").
  private loadSuppliers(): void {
    this.thirdPartiesService.search({deleted: false}).subscribe({
      next: data => this.supplierOptions = data
        .filter(p => p.type === 'LEGAL' || p.roles?.includes(PartyRole.SUPPLIER) || p.id === this.form.controls.supplier_id_fk.value)
        .map(p => ({label: partyName(p), value: p.id, sublabel: p.vat_number ?? undefined}))
        .sort((a, b) => a.label.localeCompare(b.label)),
      error: err => console.error('Errore nel caricamento dei fornitori:', err)
    });
  }

  newContract(): void {
    const supplier = this.form.controls.supplier_id_fk.value;
    this.navigator.createSupplyContract([], supplier ? {supplier_id_fk: supplier} : {}).subscribe(c => {
      if (!c) return;
      // Il fornitore segue il contratto (valueChanges): serve il contratto tra quelli caricati.
      this.loadContracts(() => this.form.controls.contratto_id_fk.setValue(c.id));
      this.form.controls.contratto_id_fk.markAsDirty();
    });
  }

  newSupplier(text: string): void {
    this.navigator.createThirdParty({company_name: nameFrom(text)}).subscribe(p => {
      if (!p) return;
      this.form.controls.supplier_id_fk.setValue(p.id);
      this.form.controls.supplier_id_fk.markAsDirty();
      this.loadSuppliers();
    });
  }

  onOptionsStale(kind: 'utilities' | 'commitments'): void {
    if (kind === 'utilities') this.loadUtilities();
    else this.loadCommitments(this.form.controls.contratto_id_fk.value);
  }

  private loadUtilities(): void {
    this.utilityService.search({deleted: false}).subscribe({
      next: data => this.utilityOptions = data
        .sort((a, b) => a.utility_id.localeCompare(b.utility_id))
        .map(u => ({
          label: u.utility_id,
          value: u.id,
          sublabel: [u.utilityType?.name, u.utility_code ? `cod. ${u.utility_code}` : null].filter(Boolean).join(' · '),
          searchText: `${u.utility_id} ${u.utility_code ?? ''} ${u.meter_number ?? ''}`,
        })),
      error: err => console.error('Errore nel caricamento delle utenze:', err)
    });
  }

  invalid(...names: string[]): boolean {
    return hasInvalid(this.form, ...names);
  }

  // Impegni selezionabili nelle quote: solo quelli del contratto della fattura.
  // contractChanged: quote a mano su impegni di un altro contratto svuotate
  // (altrimenti il Salva darebbe 400).
  private loadCommitments(contractId: number | null, contractChanged = false): void {
    if (!contractId) {
      this.commitmentOptions = [];
      this.commitments = [];
      if (contractChanged) this.dropForeignShares(new Set());
      return;
    }
    this.commitmentService.byContract(contractId).subscribe({
      next: list => {
        this.commitments = list.filter(c => !c.deleted);
        this.commitmentOptions = list.filter(c => !c.deleted).map(c => ({
          label: `${c.label === '—' ? 'Senza numero' : c.label} · competenza ${competenceLabel(c)}`,
          value: c.id,
          sublabel: `${c.chapter_label}${c.remaining !== null ? ' · rimanenza ' + this.eur(c.remaining) : ''}`,
          searchText: `${c.label} ${competenceLabel(c)} ${c.chapter_label} ${c.chapter_description ?? ''}`,
        }));
        if (contractChanged) this.dropForeignShares(new Set(list.map(c => c.id)));
      },
      error: err => console.error('Errore nel caricamento degli impegni:', err)
    });
  }

  // Quote a mano con un impegno di un altro contratto: tutte svuotate, al
  // Salva la fattura torna automatica.
  private dropForeignShares(allowed: Set<number>): void {
    const manual = this.manualShares();
    if (!manual.some(sh => !!sh.commitment_id_fk && !allowed.has(sh.commitment_id_fk))) return;
    this.editedShares = [];
    this.checkBudget();
    this.toast.add({
      severity: 'warn',
      summary: 'Impegni tornati automatici',
      detail: "Le quote a mano erano su impegni del contratto precedente: al Salva l'impegno si assegna in automatico.",
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const bad = this.lines.findIndex(l => toNumberOrNull(l.amount) === null || isNaN(Number(l.amount)));
    if (bad >= 0) {
      this.toast.add({severity: 'error', summary: `Riga ${bad + 1}: importo obbligatorio`});
      return;
    }
    const shares = this.editedShares;
    const badShare = this.sharesInvalid();
    if (badShare >= 0) {
      this.sharesTouched = true;
      this.toast.add({severity: 'error', summary: `Quota ${badShare + 1}: impegno e importo obbligatori`, detail: 'Completa il tab Impegni.'});
      return;
    }
    const v = this.form.getRawValue();
    this.dialogRef.close(plainToInstance(Invoice, {
      id: this.data.item.id,
      ...v,
      protocol_number: v.protocol_number?.trim() || null,
      total_amount: toNumberOrNull(v.total_amount),
      net_amount_excl_vat: toNumberOrNull(v.net_amount_excl_vat),
      last_invoice_arrears: toNumberOrNull(v.last_invoice_arrears) ?? 0,
      lines: this.lines,
      // Solo se modificate nel tab Impegni (assenti = invariate).
      ...(shares !== undefined ? {commitment_shares: shares} : {}),
    }));
  }

  cancel(): void {
    this.dialogRef.close(undefined);
  }
}
