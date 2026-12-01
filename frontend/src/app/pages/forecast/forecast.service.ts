import {inject, Injectable} from '@angular/core';
import {HttpClient, HttpHeaders} from '@angular/common/http';
import {Observable} from 'rxjs';
import {environment} from '../../../environments/environment';
import {AuthService} from '../../services/auth.service';
import type {
  AgreementSettingValue, ContractSettingValue, ForecastHardType, ForecastSummary, ForecastTab, TypeView,
  UtilityForecast,
} from './forecast.model';

// Fabbisogno per tipo di utenza (apis/forecast). Nessuna entità: come
// AnomaliesService, il token si aggiunge qui.
@Injectable({providedIn: 'root'})
export class ForecastService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private readonly base = `${environment.apiUrl}/forecast`;

  private headers(): HttpHeaders {
    return new HttpHeaders({Authorization: `Bearer ${this.auth.getToken() || ''}`});
  }

  summary(): Observable<ForecastSummary> {
    return this.http.get<ForecastSummary>(this.base, {headers: this.headers()});
  }

  type(tab: ForecastTab): Observable<TypeView> {
    return this.http.get<TypeView>(`${this.base}/types/${tab}`, {headers: this.headers()});
  }

  chapterUtilities(chapterId: number): Observable<UtilityForecast[]> {
    return this.http.get<UtilityForecast[]>(`${this.base}/chapters/${chapterId}`, {headers: this.headers()});
  }

  // Costo unitario a mano (null = proposto) e aumento % per l'anno dopo.
  setSetting(tab: ForecastHardType, value: {unit_price: number | null; increase_pct: number | null}): Observable<TypeView> {
    return this.http.put<TypeView>(`${this.base}/settings/${tab}`, value, {headers: this.headers()});
  }

  // Parametri di un contratto (aumento bollette, canone annuo a mano, aumento
  // del canone); risponde con la vista del tipo `tab`.
  setContractSetting(id: number, tab: ForecastTab, value: ContractSettingValue): Observable<TypeView> {
    return this.http.put<TypeView>(`${this.base}/contracts/${id}/settings`, value,
      {headers: this.headers(), params: {type: tab}});
  }

  // Parametri di una convenzione (prezzo attuale e dell'anno prossimo, aumento bollette).
  setAgreementSetting(id: number, tab: ForecastTab, value: AgreementSettingValue): Observable<TypeView> {
    return this.http.put<TypeView>(`${this.base}/agreements/${id}/settings`, value,
      {headers: this.headers(), params: {type: tab}});
  }

  recalc(): Observable<{queued: true}> {
    return this.http.post<{queued: true}>(`${this.base}/recalc`, {}, {headers: this.headers()});
  }
}
