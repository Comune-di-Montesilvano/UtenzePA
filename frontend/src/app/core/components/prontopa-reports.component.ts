import {ChangeDetectionStrategy, Component, inject, input, OnInit, signal} from '@angular/core';
import {HttpClient, HttpHeaders} from '@angular/common/http';
import {MatIconModule} from '@angular/material/icon';
import {environment} from '../../../environments/environment';
import {AuthService} from '../../services/auth.service';

interface OpenReportsResult {
  configured: boolean;
  reports: {open: number; url: string | null; types: {name: string; open: number}[]} | null;
}

// Segnalazioni aperte in ProntoPA su un immobile o un impianto: conteggio per
// tipologia e link, i dettagli restano là. Collegamento spento = niente.
@Component({
  selector: 'app-prontopa-reports',
  standalone: true,
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (result(); as r) {
      @if (r.configured) {
        <div class="sheet-section-title"><mat-icon>report_problem</mat-icon>Segnalazioni aperte</div>
        @if (r.reports; as reports) {
          <p class="reports">
            @if (reports.open) {
              <strong>{{ reports.open }}</strong>
              @for (t of reports.types; track t.name) {
                <span>{{ t.name }} {{ t.open }}</span>
              }
            } @else {
              <span>Nessuna</span>
            }
            @if (reports.open && reports.url) {
              <a [href]="reports.url" target="_blank" rel="noopener">Apri in ProntoPA</a>
            }
          </p>
        } @else {
          <p class="reports">Dato non disponibile: ProntoPA non risponde.</p>
        }
      }
    }
  `,
  styles: [`.reports { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 0 0 16px; }`],
})
export class ProntopaReportsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  readonly type = input.required<'asset' | 'plant'>();
  readonly entityId = input.required<number>();
  readonly result = signal<OpenReportsResult | null>(null);

  ngOnInit(): void {
    const headers = new HttpHeaders({Authorization: `Bearer ${this.auth.getToken() || ''}`});
    this.http
      .get<OpenReportsResult>(`${environment.apiUrl}/prontopa/open-reports/${this.type()}/${this.entityId()}`, {headers})
      .subscribe({
        next: r => this.result.set(r),
        error: () => this.result.set({configured: true, reports: null}),
      });
  }
}
