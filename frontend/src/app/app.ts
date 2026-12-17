import { Component, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { distinctUntilChanged, fromEvent } from 'rxjs';
import { AuthService } from './services/auth.service';
import { Idle, DEFAULT_INTERRUPTSOURCES } from '@ng-idle/core';
import { Keepalive } from '@ng-idle/keepalive';
import { loginQueryParams } from './core/helpers/return-url';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.scss'
})
export class App implements OnInit {
  protected readonly title = signal('montesilvano-fe');

  constructor(
    private idle: Idle,
    private keepalive: Keepalive,
    private authService: AuthService,
    private router: Router,
    private dialog: MatDialog,
  ) {}

  ngOnInit() {
    this.idle.setIdle(1800);
    this.idle.setTimeout(60);
    this.idle.setInterrupts(DEFAULT_INTERRUPTSOURCES);

    this.idle.onIdleStart.subscribe(() => console.log('Utente inattivo...'));
    this.idle.onTimeout.subscribe(() => {
      // Inattività condivisa tra le schede (ng-idle in localStorage): scade in
      // tutte insieme, la prima esce e registra il TIMEOUT, le altre seguono.
      if (!this.authService.authenticated) return;
      this.authService.logout('TIMEOUT');
      alert('Sessione scaduta per inattività');
      this.router.navigate(['/login'], { queryParams: loginQueryParams(this.router.url) });
    });

    // Il token dura 1 ora: rinnovato all'avvio (ricarica pagina) e ogni 15
    // minuti finché l'utente non è inattivo (ng-idle sospende il keepalive
    // durante l'inattività, poi scatta il logout per scadenza).
    this.keepalive.interval(900);
    this.keepalive.onPing.subscribe(() => this.refreshToken());
    this.refreshToken();
    this.followOtherTabs();

    // Ritorno sulla pagina (PC in sospensione, scheda in background): i timer
    // erano fermi, si verifica subito la sessione invece di aspettare un clic.
    // Prima l'inattività (scaduta = timeout e login), poi il token.
    fromEvent(document, 'visibilitychange').subscribe(() => {
      if (document.visibilityState !== 'visible') return;
      this.idle.interrupt();
      this.refreshToken();
    });

    // Sorveglianza dell'inattività legata alla sessione: dopo un timeout ng-idle si
    // ferma (keepalive compreso) e un nuovo login senza ricaricare la pagina deve
    // farla ripartire, altrimenti il token scade e lo si scopre solo al clic.
    // Qualsiasi uscita (inattività, refresh rifiutato, 401, Esci) chiude anche le
    // schede aperte: MatDialog non segue il routing e resterebbero sopra il login.
    this.authService.currentUser$
      .pipe(distinctUntilChanged((a, b) => !!a === !!b))
      .subscribe(user => {
        if (user) {
          this.idle.watch();
          return;
        }
        this.idle.stop();
        this.dialog.closeAll();
      });
  }

  // Login o uscita in un'altra scheda: questa la segue senza clic.
  private followOtherTabs(): void {
    this.authService.otherTab$.subscribe(event => {
      if (event === 'logout') {
        void this.router.navigate(['/login']);
      } else if (this.router.url.startsWith('/login')) {
        void this.router.navigate(['/']);
      }
    });
  }

  private refreshToken(): void {
    if (!this.authService.authenticated) return;
    this.authService.refresh().then((ok) => {
      if (ok) return;
      this.authService.logout();
      this.router.navigate(['/login'], { queryParams: loginQueryParams(this.router.url) });
    });
  }
}
