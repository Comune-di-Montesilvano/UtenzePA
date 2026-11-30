import {Component, ChangeDetectionStrategy, OnInit, inject} from '@angular/core';

import {Router, RouterModule} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {MatMenuModule} from '@angular/material/menu';
import {AuthService} from '../../services/auth.service';
import {VersionService} from '../../services/version.service';
import {ThemePreference, ThemeService} from '../../core/services/theme.service';

interface MenuItem {
  label: string;
  icon: string;
  route?: string;
  submenu?: MenuItem[];
  open?: boolean;
  // Intestazione di sezione mostrata SOPRA questa voce (solo visiva, nessun
  // click/collasso) — valorizzata solo sul primo item di ogni gruppo, per
  // raggruppare per assonanza (es. "PATRIMONIO") senza aggiungere livelli di
  // click come i submenu (vedi Impostazioni, che resta un submenu vero).
  groupLabel?: string;
  // Linea di separazione sopra questa voce (es. Impostazioni, staccate dalle sezioni operative).
  divider?: boolean;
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
  // Voci solo per gli amministratori (le API rispondono 403 agli altri).
  private readonly isAdmin = inject(AuthService).getCurrentUser()?.role === 'Admin';

  readonly theme = inject(ThemeService);

  readonly themeOptions: {value: ThemePreference; label: string; icon: string}[] = [
    {value: 'light', label: 'Chiaro', icon: 'light_mode'},
    {value: 'dark', label: 'Scuro', icon: 'dark_mode'},
    {value: 'system', label: 'Sistema', icon: 'contrast'},
  ];

  get themeIcon(): string {
    return this.themeOptions.find(o => o.value === this.theme.preference())!.icon;
  }

  menu: MenuItem[] = [
    {label: 'Dashboard', icon: 'home', route: '/dashboard'},
    {label: 'Mappa', icon: 'map', route: '/map'},
    {
      label: 'Immobili',
      icon: 'apartment',
      route: '/building',
      groupLabel: 'Patrimonio',
    },
    {label: 'Complessi', icon: 'domain', route: '/complexes'},
    {
      label: 'Utenze',
      icon: 'bolt',
      route: '/utilities',
    },
    {
      label: 'Impianti',
      icon: 'settings_input_component',
      route: '/plants',
    },
    {
      label: 'Contratti immobiliari',
      icon: 'real_estate_agent',
      route: '/utilizer-grant',
    },
    {label: 'Atti', icon: 'gavel', route: '/acts'},
    {label: 'Soggetti terzi', icon: 'groups', route: '/third-parties', groupLabel: 'Gestione economica'},
    {label: 'Capitoli di spesa', icon: 'attach_money', route: '/budget-chapter'},
    {label: 'Impegni', icon: 'request_quote', route: '/commitments'},
    {label: 'Fabbisogno', icon: 'query_stats', route: '/forecast'},
    {label: 'Fatture', icon: 'receipt_long', route: '/invoices'},
    {label: 'Contratti di fornitura', icon: 'description', route: '/contracts'},
    {label: 'Convenzioni CONSIP', icon: 'handshake', route: '/consip-agreement'},
    {label: 'Impostazioni', icon: 'settings', divider: true, submenu: [
        {label: 'Tipologie immobili', icon: 'category', route: '/asset-nature'},
        {label: 'Funzioni immobili', icon: 'widgets', route: '/asset-function'},
        {label: 'Tipologie uso contatore', icon: 'sell', route: '/utility-types'},
        {label: 'Tipi di atto', icon: 'gavel', route: '/act-types'},
        {label: 'Destinazioni di spesa', icon: 'place', route: '/spending-destinations'},
        {label: 'Utenti e ruoli', icon: 'group', route: '/system-users'},
        {label: 'Log attività', icon: 'history', route: '/audit-log'},
        {label: 'Backup e manutenzione', icon: 'storage', route: '/backup-import'},
        {label: 'Import fatture', icon: 'mark_email_read', route: '/invoice-import'},
        ...(this.isAdmin ? [{label: 'Contabilità', icon: 'account_balance', route: '/accounting-import'}] : []),
        {label: 'Branding', icon: 'palette', route: '/branding'},
      ]},
    {label: 'Guida', icon: 'help_outline', route: '/guida'},
  ];

  toggleSubmenu(item: MenuItem) {
    if (item.submenu) {
      item.open = !item.open;
    }
  }

  onSubmenuItemClick(parent: MenuItem) {
    this.menu.forEach(m => {
      if (m !== parent) {
        m.open = false;
      }
    });
    parent.open = true;
  }

  // rif. publiccode.yml "url" — non letto a runtime dal frontend (file
  // servito solo per compliance AGID), duplicato qui come costante.
  repoUrl = 'https://github.com/Comune-di-Montesilvano/UtenzePA';

  constructor(private router: Router, private authService: AuthService, private versionService: VersionService) {
  }

  ngOnInit() {
    this.versionService.getVersion().then(v => this.appVersion = v);
  }

  logout() {
    this.authService.logout('LOGOUT');
    this.router.navigate(['/login']);
  }

  onMainItemClick() {
    this.menu.forEach(m => m.open = false);
  }
}
