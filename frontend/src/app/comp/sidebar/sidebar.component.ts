import {Component, ChangeDetectionStrategy, DestroyRef, ElementRef, OnInit, afterNextRender, inject, Injector} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {NavigationEnd, Router, RouterModule} from '@angular/router';
import {filter} from 'rxjs';
import {MatIconModule} from '@angular/material/icon';
import {MatMenuModule} from '@angular/material/menu';
import {AuthService} from '../../services/auth.service';
import {VersionService} from '../../services/version.service';
import {ThemePreference, ThemeService} from '../../core/services/theme.service';
import {
  BOTTOM_LINKS,
  buildNavGroups,
  groupForUrl,
  groupToOpen,
  loadOpenGroups,
  NavGroup,
  saveOpenGroups,
  TOP_LINKS,
} from './sidebar-menu';

// localStorage può lanciare solo a essere letto (storage negato dal browser).
function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

@Component({
             selector: 'app-sidebar',
             standalone: true,
             imports: [RouterModule, MatIconModule, MatMenuModule],
             templateUrl: './sidebar.component.html',
             changeDetection: ChangeDetectionStrategy.Eager,
             styleUrls: ['./sidebar.components.scss']
           })
export class SidebarComponent implements OnInit {
  appVersion = '';
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly versionService = inject(VersionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);
  private readonly storage = safeLocalStorage();

  readonly theme = inject(ThemeService);

  readonly themeOptions: {value: ThemePreference; label: string; icon: string}[] = [
    {value: 'light', label: 'Chiaro', icon: 'light_mode'},
    {value: 'dark', label: 'Scuro', icon: 'dark_mode'},
    {value: 'system', label: 'Sistema', icon: 'contrast'},
  ];

  get themeIcon(): string {
    return this.themeOptions.find(o => o.value === this.theme.preference())!.icon;
  }

  readonly topLinks = TOP_LINKS;
  readonly bottomLinks = BOTTOM_LINKS;
  // Voci solo per gli amministratori (le API rispondono 403 agli altri).
  readonly groups: NavGroup[] = buildNavGroups(this.authService.getCurrentUser()?.role === 'Admin');

  // Gruppi aperti, ricordati nel browser; il gruppo della pagina corrente si
  // apre da solo a ogni navigazione verso una sua pagina.
  openGroups = loadOpenGroups(this.storage);
  activeGroupId: string | null = null;
  private lastUrl: string | null = null;

  // rif. publiccode.yml "url" — non letto a runtime dal frontend (file
  // servito solo per compliance AGID), duplicato qui come costante.
  repoUrl = 'https://github.com/Comune-di-Montesilvano/UtenzePA';

  ngOnInit() {
    this.versionService.getVersion().then(v => this.appVersion = v);
    this.onNavigated(this.router.url);
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef))
      .subscribe(e => {
        this.onNavigated(e.urlAfterRedirects);
        this.revealActive();
      });
    this.revealActive();
  }

  // La voce della vista corrente resta visibile anche se il menu è scorso
  // (voci in fondo: Log attività, Impostazioni...).
  private revealActive(): void {
    // routerLinkActive mette la classe dopo il render: si cerca al giro successivo.
    afterNextRender(() => setTimeout(() => {
      const active = (this.host.nativeElement as HTMLElement).querySelector('.menu-item.active-link');
      active?.scrollIntoView({block: 'nearest'});
    }), {injector: this.injector});
  }

  isOpen(id: string): boolean {
    return this.openGroups.has(id);
  }

  toggleGroup(id: string): void {
    if (this.openGroups.has(id)) {
      this.openGroups.delete(id);
    } else {
      this.openGroups.add(id);
    }
    saveOpenGroups(this.storage, this.openGroups);
  }

  private onNavigated(url: string): void {
    this.activeGroupId = groupForUrl(this.groups, url);
    const toOpen = groupToOpen(this.groups, this.lastUrl, url);
    this.lastUrl = url;
    if (toOpen && !this.openGroups.has(toOpen)) {
      this.openGroups.add(toOpen);
      saveOpenGroups(this.storage, this.openGroups);
    }
  }

  logout() {
    this.authService.logout('LOGOUT');
    this.router.navigate(['/login']);
  }
}
