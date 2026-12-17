import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router, UrlTree } from '@angular/router';
import { SetupService } from '../services/setup.service';
import { AuthService } from '../services/auth.service';
import { safeReturnUrl } from '../core/helpers/return-url';

// Simmetrico a SetupGuard: se il setup è ancora disponibile (nessun utente
// creato), non ha senso mostrare la pagina di login — non c'è nessuno con
// cui autenticarsi. Applicato sulla route 'login', dove AuthGuard fa
// confluire chiunque non sia autenticato.
@Injectable({
  providedIn: 'root'
})
export class RedirectToSetupGuard implements CanActivate {
  constructor(private setup: SetupService, private router: Router, private auth: AuthService) {}

  async canActivate(route: ActivatedRouteSnapshot): Promise<boolean | UrlTree> {
    // Già autenticato: il login non serve, si va alla pagina richiesta o alla dashboard.
    if (this.auth.authenticated) {
      return this.router.parseUrl(safeReturnUrl(route.queryParamMap.get('returnUrl')));
    }
    const available = await this.setup.getStatus();
    if (available) {
      this.router.navigate(['/setup']);
      return false;
    }
    return true;
  }
}
