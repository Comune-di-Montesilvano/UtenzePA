import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { AuthGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';

describe('AuthGuard', () => {
  let auth: { authenticated: boolean };
  let guard: AuthGuard;
  let router: Router;

  beforeEach(() => {
    auth = { authenticated: false };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    });
    guard = TestBed.inject(AuthGuard);
    router = TestBed.inject(Router);
  });

  const state = (url: string) => ({ url }) as RouterStateSnapshot;
  const route = {} as ActivatedRouteSnapshot;

  it('lascia passare chi ha la sessione', () => {
    auth.authenticated = true;
    expect(guard.canActivate(route, state('/utilities'))).toBe(true);
  });

  // Link diretto senza sessione: dopo il login si apre la pagina del link.
  it('senza sessione manda al login con la pagina richiesta', () => {
    const result = guard.canActivate(route, state('/utilities?selectedId=12'));
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/login?returnUrl=%2Futilities%3FselectedId%3D12');
  });

  it('dalla dashboard: login senza returnUrl', () => {
    const result = guard.canActivate(route, state('/'));
    expect(router.serializeUrl(result as UrlTree)).toBe('/login');
  });
});
