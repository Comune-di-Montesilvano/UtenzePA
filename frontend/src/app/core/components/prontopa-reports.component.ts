import {ChangeDetectionStrategy, Component, inject, Injectable, input} from '@angular/core';
import {HttpClient, HttpHeaders} from '@angular/common/http';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {catchError, map, Observable, of} from 'rxjs';
import {environment} from '../../../environments/environment';
import {AuthService} from '../../services/auth.service';

export interface OpenReports {
  open: number;
  url: string | null;
  types: {name: string; open: number}[];
}

// Collegamento acceso; reports null = ProntoPA non risponde, mai uno zero.
export interface OpenReportsState {
  reports: OpenReports | null;
}

@Injectable({providedIn: 'root'})
export class ProntopaReportsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  // null = collegamento spento: la scheda non mostra il tab.
  openReports(type: 'asset' | 'plant', id: number): Observable<OpenReportsState | null> {
    const headers = new HttpHeaders({Authorization: `Bearer ${this.auth.getToken() || ''}`});
    return this.http
      .get<{configured: boolean; reports: OpenReports | null}>(
        `${environment.apiUrl}/prontopa/open-reports/${type}/${id}`, {headers})
      .pipe(
        map(r => (r.configured ? {reports: r.reports} : null)),
        catchError(() => of({reports: null})),
      );
  }
}

// Tab Segnalazioni di immobili e impianti: guasti aperti in ProntoPA, contati
// per tipologia, e il link. I dettagli restano là.
@Component({
  selector: 'app-prontopa-reports',
  standalone: true,
  imports: [MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (reports(); as r) {
      @if (r.open) {
        <div class="sheet-section-title"><mat-icon>report_problem</mat-icon>Segnalazioni aperte</div>
        <ul class="types">
          @for (t of r.types; track t.name) {
            <li><span>{{ t.name }}</span><strong>{{ t.open }}</strong></li>
          }
        </ul>
        @if (r.url) {
          <a mat-stroked-button [href]="r.url" target="_blank" rel="noopener">
            <mat-icon>open_in_new</mat-icon>Apri in ProntoPA
          </a>
        }
      } @else {
        <p class="sheet-empty">Nessuna segnalazione aperta.</p>
      }
    } @else {
      <p class="sheet-empty">Dato non disponibile: ProntoPA non risponde.</p>
    }
  `,
  styles: [`
    .types { list-style: none; margin: 0 0 16px; padding: 0; max-width: 480px; }
    .types li { display: flex; justify-content: space-between; gap: 16px; padding: 8px 0; border-bottom: 1px solid var(--sheet-border); }
  `],
})
export class ProntopaReportsComponent {
  readonly reports = input.required<OpenReports | null>();
}
