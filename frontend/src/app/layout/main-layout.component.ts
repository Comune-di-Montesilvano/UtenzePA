import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { ThemePreference, ThemeService } from '../core/services/theme.service';
import { GUIDA_PER_PAGINA } from '../pages/guida/guida';
import { SidebarComponent } from '../comp/sidebar/sidebar.component';
import { AuthService } from '../services/auth.service';
import { BrandingService } from '../services/branding.service';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterModule, MatIconModule, MatMenuModule, MatDividerModule, SidebarComponent],
  templateUrl: './main-layout.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./main-layout.component.scss']
})
export class MainLayoutComponent {

  userInitials: string = '';
  userName = '';
  readonly theme = inject(ThemeService);
  readonly themeOptions: {value: ThemePreference; label: string; icon: string}[] = [
    {value: 'light', label: 'Chiaro', icon: 'light_mode'},
    {value: 'dark', label: 'Scuro', icon: 'dark_mode'},
    {value: 'system', label: 'Sistema', icon: 'contrast'},
  ];
  entityName = inject(BrandingService).current().entity_name;
  logo = inject(BrandingService).current().logo;

  private router = inject(Router);

  constructor(private authService: AuthService) {}

  // Sezione della guida per la pagina corrente (primo segmento dell'URL).
  get guidaFragment(): string | undefined {
    const page = this.router.url.split(/[/?#]/)[1] ?? '';
    return GUIDA_PER_PAGINA[page];
  }

  ngOnInit() {
    const user = this.authService.getCurrentUser();
    if (user) this.setUser(user.firstName, user.lastName);

    this.authService.currentUser$.subscribe(u => {
      if (u) this.setUser(u.firstName, u.lastName);
    });
  }

  private setUser(firstName: string, lastName: string): void {
    this.userInitials = this.getInitials(firstName, lastName);
    this.userName = [firstName, lastName].filter(Boolean).join(' ');
  }

  logout(): void {
    this.authService.logout('LOGOUT');
    this.router.navigate(['/login']);
  }

  private getInitials(firstName: string, lastName: string): string {
    const f = firstName?.charAt(0).toUpperCase() || '';
    const l = lastName?.charAt(0).toUpperCase() || '';
    return f + l;
  }

}
