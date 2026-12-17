import {inject, Injectable} from '@angular/core';
import {HttpClient, HttpHeaders} from '@angular/common/http';
import {Observable} from 'rxjs';
import {environment} from '../../../environments/environment';
import {AuthService} from '../../services/auth.service';
import {ChapterSummary, PerimeterCosts, YearSpending} from './spending.model';

// Spesa calcolata dalle fatture (sola lettura). Header Authorization a mano.
@Injectable({providedIn: 'root'})
export class SpendingService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private readonly api = environment.apiUrl;

  private headers(): HttpHeaders {
    return new HttpHeaders({Authorization: `Bearer ${this.auth.getToken() || ''}`});
  }

  utility(id: number): Observable<YearSpending[]> {
    return this.http.get<YearSpending[]>(`${this.api}/utilities/${id}/spending`, {headers: this.headers()});
  }

  // Costi e consumi di un immobile o impianto nel periodo [from, to] (AAAA-MM-GG).
  costs(kind: 'asset' | 'plant', id: number, from: string, to: string): Observable<PerimeterCosts> {
    const path = kind === 'asset' ? 'assets' : 'plants';
    return this.http.get<PerimeterCosts>(`${this.api}/${path}/${id}/costs`, {headers: this.headers(), params: {from, to}});
  }

  // Solo la spesa dell'immobile nel periodo (riepilogo della scheda, senza consumi).
  assetSpend(id: number, from: string, to: string): Observable<{spend: number}> {
    return this.http.get<{spend: number}>(`${this.api}/assets/${id}/spend`, {headers: this.headers(), params: {from, to}});
  }

  contractChapters(id: number): Observable<ChapterSummary[]> {
    return this.http.get<ChapterSummary[]>(`${this.api}/contracts/${id}/chapters-summary`, {headers: this.headers()});
  }
}
