import { AuthService, LoggedUser } from './auth.service';

const USER: LoggedUser = { firstName: 'Utente', lastName: 'Demo', email: 'demo@example.org', role: 'Admin', id: 7 };

// Evento come lo riceve un'altra scheda dopo una scrittura in localStorage.
function fromOtherTab(key: string | null): void {
  window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }));
}

describe('AuthService (sessione condivisa tra le schede)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('una scheda nuova trova la sessione in localStorage', () => {
    localStorage.setItem('auth_token', 'tok');
    localStorage.setItem('auth_user', JSON.stringify(USER));
    const auth = new AuthService();
    expect(auth.authenticated).toBe(true);
    expect(auth.getToken()).toBe('tok');
  });

  it('sposta in localStorage la sessione di una scheda aperta prima dell\'aggiornamento', () => {
    sessionStorage.setItem('auth_token', 'old');
    sessionStorage.setItem('auth_user', JSON.stringify(USER));
    const auth = new AuthService();
    expect(auth.getToken()).toBe('old');
    expect(sessionStorage.getItem('auth_token')).toBeNull();
  });

  it('uscita in un\'altra scheda: utente null ed evento logout', () => {
    localStorage.setItem('auth_token', 'tok');
    localStorage.setItem('auth_user', JSON.stringify(USER));
    const auth = new AuthService();
    const events: string[] = [];
    let user: LoggedUser | null = USER;
    auth.otherTab$.subscribe(e => events.push(e));
    auth.currentUser$.subscribe(u => (user = u));

    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    fromOtherTab('auth_user');

    expect(user).toBeNull();
    expect(events).toEqual(['logout']);
  });

  it('login in un\'altra scheda: utente impostato ed evento login', () => {
    const auth = new AuthService();
    const events: string[] = [];
    auth.otherTab$.subscribe(e => events.push(e));

    localStorage.setItem('auth_token', 'tok');
    localStorage.setItem('auth_user', JSON.stringify(USER));
    fromOtherTab('auth_user');

    expect(auth.authenticated).toBe(true);
    expect(events).toEqual(['login']);
  });

  it('il rinnovo del token in un\'altra scheda non genera eventi', () => {
    localStorage.setItem('auth_token', 'tok');
    localStorage.setItem('auth_user', JSON.stringify(USER));
    const auth = new AuthService();
    const events: string[] = [];
    auth.otherTab$.subscribe(e => events.push(e));

    localStorage.setItem('auth_token', 'tok2');
    fromOtherTab('auth_token');

    expect(events).toEqual([]);
    expect(auth.getToken()).toBe('tok2');
  });

  it('localStorage.clear() in un\'altra scheda (key null) = uscita', () => {
    localStorage.setItem('auth_token', 'tok');
    localStorage.setItem('auth_user', JSON.stringify(USER));
    const auth = new AuthService();
    const events: string[] = [];
    auth.otherTab$.subscribe(e => events.push(e));

    localStorage.clear();
    fromOtherTab(null);

    expect(events).toEqual(['logout']);
  });
});
