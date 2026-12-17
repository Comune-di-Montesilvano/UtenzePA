import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../services/auth.service';

export type OutageNoticeStatusValue = 'SENT' | 'IGNORED' | 'SEND_FAILED' | 'SKIPPED_OLD' | 'DUPLICATE';

export interface OutageNoticeRow {
  id: number;
  received_at: string | null;
  subject: string;
  sender: string;
  status: OutageNoticeStatusValue;
  pods_count: number;
  recipients_count: number | null;
  error: string | null;
}

// Stato degli avvisi e-distribuzione (backend OutageNoticesStatus).
export interface OutageNoticesStatus {
  configured: boolean;
  forcedOff: boolean;
  enabled: boolean;
  running: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  recipients: number;
  notices: OutageNoticeRow[];
}

export interface OutageNoticeRecipient {
  id: number;
  email: string;
}

@Injectable({ providedIn: 'root' })
export class OutageNoticesService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private readonly BASE_URL = environment.apiUrl + '/outage-notices';

  private headers(): { headers: HttpHeaders } {
    return { headers: new HttpHeaders({ Authorization: `Bearer ${this.auth.getToken() || ''}` }) };
  }

  status(): Observable<OutageNoticesStatus> {
    return this.http.get<OutageNoticesStatus>(`${this.BASE_URL}/status`, this.headers());
  }

  setEnabled(enabled: boolean): Observable<OutageNoticesStatus> {
    return this.http.patch<OutageNoticesStatus>(this.BASE_URL, { enabled }, this.headers());
  }

  // Avvia un giro in background: risponde subito con running = true.
  run(): Observable<OutageNoticesStatus> {
    return this.http.post<OutageNoticesStatus>(`${this.BASE_URL}/run`, {}, this.headers());
  }

  recipients(): Observable<OutageNoticeRecipient[]> {
    return this.http.get<OutageNoticeRecipient[]>(`${this.BASE_URL}/recipients`, this.headers());
  }

  // Uno o più indirizzi separati da virgola: quelli già presenti tornano in `skipped`.
  addRecipients(email: string): Observable<{ added: string[]; skipped: string[] }> {
    return this.http.post<{ added: string[]; skipped: string[] }>(`${this.BASE_URL}/recipients`, { email }, this.headers());
  }

  removeRecipient(id: number): Observable<void> {
    return this.http.delete<void>(`${this.BASE_URL}/recipients/${id}`, this.headers());
  }

  sendTest(): Observable<void> {
    return this.http.post<void>(`${this.BASE_URL}/test`, {}, this.headers());
  }
}
