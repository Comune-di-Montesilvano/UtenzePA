import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../core/components/confirm-dialog.component';
import {
  OutageNoticeRecipient,
  OutageNoticesService,
  OutageNoticesStatus,
  OutageNoticeStatusValue,
} from './outage-notices.service';

const STATUS_POLL_MS = 3000;

// Esiti del registro (backend OutageNoticeStatus).
export const OUTAGE_STATUS_LABELS: Record<OutageNoticeStatusValue, string> = {
  SENT: 'Inoltrato',
  IGNORED: 'Non di e-distribuzione',
  SEND_FAILED: 'Invio fallito',
  SKIPPED_OLD: 'Date passate',
  DUPLICATE: 'Doppione',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Come recipientTokens del backend: virgola, punto e virgola, spazi o a capo; «Nome <indirizzo>»
// tiene l'indirizzo. Solo pattern lineari: il testo lo scrive l'utente.
function recipientTokens(text: string): string[] {
  return text
    .replace(/"[^"]*"/g, ' ')
    .split(/[,;\n]/)
    .flatMap((piece) => {
      const inner = /<([^<>]*)>/.exec(piece);
      return (inner ? inner[1] : piece).split(/\s+/);
    })
    .filter(Boolean);
}

// Impostazioni → Avvisi e-distribuzione (solo Admin, come le API): casella
// letta ogni 15 minuti, avvisi inoltrati in Ccn all'elenco con le forniture.
@Component({
  selector: 'app-outage-notices-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSlideToggleModule,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div style="padding: 1rem; display: flex; flex-direction: column; gap: 1rem; max-width: 820px;">
      <h2 style="margin: 0;">Avvisi e-distribuzione</h2>
      <p style="margin: 0;">
        Ogni 15 minuti UtenzePA legge in sola lettura la casella che riceve gli avvisi di e-distribuzione
        (lavori programmati e simili), li copia così come sono e aggiunge sotto ogni fornitura cosa alimenta:
        immobili, impianti, stato dell'utenza. Poi li inoltra a tutti gli indirizzi dell'elenco, in Ccn.
      </p>

      @if (status; as s) {
        @if (!s.configured) {
          <p style="color: var(--app-error); margin: 0;">
            Non configurato: mancano OUTAGE_IMAP_HOST, OUTAGE_IMAP_USER o OUTAGE_IMAP_PASSWORD sul server.
          </p>
        } @else if (s.forcedOff) {
          <p style="color: var(--app-error); margin: 0;">
            Spento dal server (OUTAGE_NOTICES_DISABLED=true): l'interruttore non ha effetto.
          </p>
        }

        <div style="display: flex; align-items: center; gap: 1rem; flex-wrap: wrap;">
          <mat-slide-toggle [checked]="s.enabled" [disabled]="saving || !s.configured" (change)="toggle($event.checked)">
            {{ s.enabled ? 'Acceso' : 'Spento' }}
          </mat-slide-toggle>
          <button mat-flat-button [disabled]="running || !s.configured || s.forcedOff || !s.enabled" (click)="runNow()">
            @if (running) {
              <mat-spinner diameter="18" style="display: inline-block; margin-right: 0.5rem;"></mat-spinner>
              In corso…
            } @else {
              Leggi ora
            }
          </button>
          <button mat-stroked-button [disabled]="testing || !s.configured || !recipients.length" (click)="sendTest()">
            Invia di prova
          </button>
        </div>

        <div>
          <p style="margin: 0.25rem 0;">Ultimo giro: {{ s.lastRunAt ? (s.lastRunAt | date: 'dd/MM/yyyy HH:mm') : 'mai' }}</p>
          <p style="margin: 0.25rem 0;">
            Ultimo giro riuscito: {{ s.lastSuccessAt ? (s.lastSuccessAt | date: 'dd/MM/yyyy HH:mm') : 'mai' }}
          </p>
          @if (s.lastError) {
            <p style="margin: 0.25rem 0; color: var(--app-error);">Ultimo errore: {{ s.lastError }}</p>
          }
        </div>

        <section>
          <h3 style="margin: 0 0 0.5rem;">Destinatari</h3>
          <form style="display: flex; gap: 0.5rem; align-items: baseline; flex-wrap: wrap;" (ngSubmit)="addRecipient()">
            <mat-form-field appearance="outline" style="flex: 1 1 280px;">
              <mat-label>Indirizzi email</mat-label>
              <input matInput type="text" name="email" [(ngModel)]="newEmail" autocomplete="off" />
              <mat-hint>Uno o più, separati da virgola</mat-hint>
            </mat-form-field>
            <button mat-flat-button type="submit" [disabled]="!validEmail || adding">Aggiungi</button>
          </form>
          <table class="app-simple-table">
            <thead>
              <tr>
                <th>Email</th>
                <th class="num"><span class="cdk-visually-hidden">Azioni</span></th>
              </tr>
            </thead>
            <tbody>
              @for (r of recipients; track r.id) {
                <tr>
                  <td>{{ r.email }}</td>
                  <td class="col-actions">
                    <button mat-icon-button type="button" [attr.aria-label]="'Rimuovi ' + r.email" (click)="removeRecipient(r)">
                      <mat-icon>delete</mat-icon>
                    </button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="2" class="cell-empty">Nessun destinatario: gli avvisi non vengono inoltrati.</td></tr>
              }
            </tbody>
          </table>
        </section>

        <section>
          <h3 style="margin: 0 0 0.5rem;">Ultimi avvisi letti</h3>
          <table class="app-simple-table">
            <thead>
              <tr>
                <th>Ricevuto</th>
                <th>Oggetto</th>
                <th>Esito</th>
                <th class="num">Forniture</th>
                <th class="num">Destinatari</th>
              </tr>
            </thead>
            <tbody>
              @for (n of s.notices; track n.id) {
                <tr>
                  <td>{{ n.received_at ? (n.received_at | date: 'dd/MM/yyyy HH:mm') : '—' }}</td>
                  <td>
                    <span class="cell-title">{{ n.subject || '(senza oggetto)' }}</span>
                    <span class="cell-sub">{{ n.sender }}</span>
                  </td>
                  <td [style.color]="n.status === 'SEND_FAILED' ? 'var(--app-error)' : null">
                    {{ statusLabel[n.status] }}{{ n.error ? ' · ' + n.error : '' }}
                  </td>
                  <td class="num">{{ n.pods_count }}</td>
                  <td class="num">{{ n.recipients_count ?? '—' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="cell-empty">Nessun avviso letto finora.</td></tr>
              }
            </tbody>
          </table>
        </section>
      } @else {
        <mat-spinner diameter="32"></mat-spinner>
      }
    </div>
  `,
})
export class OutageNoticesPageComponent implements OnInit, OnDestroy {
  private service = inject(OutageNoticesService);
  private toastService = inject(ToastService);
  private dialog = inject(MatDialog);

  readonly statusLabel = OUTAGE_STATUS_LABELS;
  status: OutageNoticesStatus | null = null;
  recipients: OutageNoticeRecipient[] = [];
  newEmail = '';
  saving = false;
  running = false;
  testing = false;
  adding = false;
  private pollHandle: ReturnType<typeof setTimeout> | null = null;

  get validEmail(): boolean {
    const tokens = recipientTokens(this.newEmail);
    return tokens.length > 0 && tokens.every((t) => EMAIL_RE.test(t));
  }

  ngOnInit(): void {
    this.load();
    this.loadRecipients();
  }

  ngOnDestroy(): void {
    if (this.pollHandle) clearTimeout(this.pollHandle);
  }

  private load(): void {
    this.service.status().subscribe({
      next: (status) => this.apply(status),
      error: (err) => this.error('Stato non disponibile', err),
    });
  }

  private loadRecipients(): void {
    this.service.recipients().subscribe({
      next: (rows) => (this.recipients = rows),
      error: (err) => this.error('Destinatari non disponibili', err),
    });
  }

  private apply(status: OutageNoticesStatus): void {
    const finished = this.running && !status.running;
    this.status = status;
    this.running = status.running;
    if (this.pollHandle) clearTimeout(this.pollHandle);
    this.pollHandle = status.running ? setTimeout(() => this.load(), STATUS_POLL_MS) : null;
    if (finished) {
      this.toastService.add(
        status.lastError
          ? { severity: 'error', summary: 'Lettura non riuscita', detail: status.lastError }
          : { severity: 'success', summary: 'Lettura completata' },
      );
    }
  }

  toggle(enabled: boolean): void {
    this.saving = true;
    this.service.setEnabled(enabled).subscribe({
      next: (status) => {
        this.saving = false;
        this.apply(status);
      },
      error: (err) => {
        this.saving = false;
        this.error('Interruttore non salvato', err);
        this.load();
      },
    });
  }

  runNow(): void {
    this.running = true;
    this.service.run().subscribe({
      next: (status) => this.apply(status),
      error: (err) => {
        this.running = false;
        this.error('Lettura non avviata', err);
        this.load();
      },
    });
  }

  sendTest(): void {
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        width: '380px',
        data: {
          title: 'Invia di prova',
          message: `L'ultimo avviso ricevuto viene inviato a tutti i ${this.recipients.length} destinatari, con «[PROVA]» nell'oggetto.`,
          confirmLabel: 'Invia',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.testing = true;
        this.service.sendTest().subscribe({
          next: () => {
            this.testing = false;
            this.toastService.add({ severity: 'success', summary: 'Avviso di prova inviato' });
          },
          error: (err) => {
            this.testing = false;
            this.error('Invio di prova non riuscito', err);
          },
        });
      });
  }

  addRecipient(): void {
    if (!this.validEmail) return;
    this.adding = true;
    this.service.addRecipients(this.newEmail.trim()).subscribe({
      next: ({ added, skipped }) => {
        this.adding = false;
        this.newEmail = '';
        this.toastService.add({
          severity: 'success',
          summary: added.length === 1 ? 'Destinatario aggiunto' : `${added.length} destinatari aggiunti`,
          detail: skipped.length ? `Già nell'elenco: ${skipped.join(', ')}` : undefined,
        });
        this.loadRecipients();
        this.load();
      },
      error: (err) => {
        this.adding = false;
        this.error('Destinatario non aggiunto', err);
      },
    });
  }

  removeRecipient(r: OutageNoticeRecipient): void {
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        width: '350px',
        data: {
          title: 'Rimuovi destinatario',
          message: `Togliere ${r.email} dall'elenco?`,
          confirmLabel: 'Rimuovi',
          danger: true,
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.service.removeRecipient(r.id).subscribe({
          next: () => {
            this.loadRecipients();
            this.load();
          },
          error: (err) => this.error('Destinatario non rimosso', err),
        });
      });
  }

  private error(summary: string, err: { error?: { message?: string | string[] } }): void {
    const message = err?.error?.message;
    this.toastService.add({ severity: 'error', summary, detail: Array.isArray(message) ? message.join(', ') : (message ?? '') });
  }
}
