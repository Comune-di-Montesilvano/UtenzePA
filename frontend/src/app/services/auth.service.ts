import { Injectable } from '@angular/core';
import axios from 'axios';
import { environment } from '../../environments/environment';
import { BehaviorSubject, Subject } from 'rxjs';

export interface LoggedUser {
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  id: number;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private TOKEN_KEY = 'auth_token';
  private USER_KEY = 'auth_user';
  private BASE_URL = environment.apiUrl;
  public message_error = '';

  private currentUserSubject = new BehaviorSubject<LoggedUser | null>(null);
  public currentUser$ = this.currentUserSubject.asObservable();

  // Login o uscita fatti in un'altra scheda dello stesso browser.
  private otherTabSubject = new Subject<'login' | 'logout'>();
  public otherTab$ = this.otherTabSubject.asObservable();

  // Sessione in localStorage, condivisa tra le schede del browser (v1.71.5):
  // una scheda nuova è già dentro, Esci/inattività/401 in una le chiude tutte,
  // il token rinnovato da una vale per tutte (getToken legge sempre lo storage).
  constructor() {
    this.migrateFromSessionStorage();

    const user = this.storedUser();
    if (this.getToken() && user) {
      this.currentUserSubject.next(user);
    }

    window.addEventListener('storage', (event) => this.onStorage(event));
  }

  // Schede aperte prima dell'aggiornamento: la sessione era in sessionStorage.
  private migrateFromSessionStorage(): void {
    const token = sessionStorage.getItem(this.TOKEN_KEY);
    const user = sessionStorage.getItem(this.USER_KEY);
    sessionStorage.removeItem(this.TOKEN_KEY);
    sessionStorage.removeItem(this.USER_KEY);
    if (token && user && !localStorage.getItem(this.TOKEN_KEY)) {
      localStorage.setItem(this.TOKEN_KEY, token);
      localStorage.setItem(this.USER_KEY, user);
    }
  }

  private storedUser(): LoggedUser | null {
    const raw = localStorage.getItem(this.USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as LoggedUser;
    } catch {
      return null;
    }
  }

  // L'evento arriva solo alle altre schede. Il login scrive prima il token poi
  // l'utente, quindi la chiave dell'utente decide; il rinnovo del token non
  // tocca l'utente e non serve gestirlo.
  private onStorage(event: StorageEvent): void {
    if (event.storageArea !== localStorage) return;
    if (event.key !== this.USER_KEY && event.key !== null) return;
    const user = this.getToken() ? this.storedUser() : null;
    const wasIn = !!this.currentUserSubject.value;
    if (user) {
      this.currentUserSubject.next(user);
      if (!wasIn) this.otherTabSubject.next('login');
    } else if (wasIn) {
      this.currentUserSubject.next(null);
      this.otherTabSubject.next('logout');
    }
  }

  async login(username: string, password: string): Promise<boolean> {
    this.message_error = '';
    try {
      const response = await axios.post(`${this.BASE_URL}/authModule/login`, {
        email: username,
        password
      });

      if(response.data.status == 'error_deleted'){
        this.message_error = 'Utente disattivato';
        return false;
      }

      const token = response.data?.token?.access_token;
      const userData: LoggedUser = response.data?.user;
      if (token) {
        localStorage.setItem(this.TOKEN_KEY, token);
        localStorage.setItem(this.USER_KEY, JSON.stringify(userData));
        this.currentUserSubject.next(userData);
        return true;
      }

      return false;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.data?.code === 'MAINTENANCE') {
        this.message_error = error.response.data.message;
      }
      return false;
    }
  }

  // reason: registra uscita o scadenza nel log accessi (finché il token è
  // valido). Senza reason (401: token già non valido) nessuna chiamata.
  logout(reason?: 'LOGOUT' | 'TIMEOUT'): void {
    const token = this.getToken();
    if (reason && token) {
      axios.post(`${this.BASE_URL}/authModule/logout`, { reason }, {
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
    this.currentUserSubject.next(null);
  }

  // Rinnovo del token durante la sessione (il token dura 1 ora). false = il
  // backend ha rifiutato (utente cancellato/disattivato o token scaduto).
  async refresh(): Promise<boolean> {
    const token = this.getToken();
    if (!token) return true;
    try {
      const response = await axios.post(`${this.BASE_URL}/authModule/refresh`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const next = response.data?.access_token;
      if (next) localStorage.setItem(this.TOKEN_KEY, next);
      return true;
    } catch (error) {
      // Solo un rifiuto esplicito chiude la sessione: un errore di rete
      // momentaneo riprova al giro successivo.
      return !(axios.isAxiosError(error) && error.response?.status === 401);
    }
  }

  get authenticated(): boolean {
    return !!this.getToken();
  }

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY);
  }

  async generateOtp(email: string): Promise<boolean> {
    try {
      const response = await axios.post(`${this.BASE_URL}/authModule/generate-otp`, { email });
      return response.data?.status === 'ok';
    } catch (error) {
      console.error('Generate OTP error:', error);
      return false;
    }
  }

  async resetPassword(email: string, otp: string, newPassword: string): Promise<boolean> {
    try {
      const response = await axios.post(`${this.BASE_URL}/authModule/reset-password`, {
        email,
        otp,
        newPassword,
      });
      return response.data?.status === 'ok';
    } catch (error) {
      console.error('Reset password error:', error);
      return false;
    }
  }

  getCurrentUser(): LoggedUser | null {
    return this.currentUserSubject.value;
  }
}
