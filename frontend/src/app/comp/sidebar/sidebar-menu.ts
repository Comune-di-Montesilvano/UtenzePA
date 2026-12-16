// Struttura del menu laterale a categorie collassabili e logica pura (gruppo
// della pagina corrente, stato aperto salvato nel browser), separata dal
// componente per poterla provare senza TestBed.

export interface NavLink {
  label: string;
  icon: string;
  route: string;
}

// label = sottotitolo solo visivo dentro il gruppo (es. «Anagrafiche»).
export interface NavSection {
  label?: string;
  links: NavLink[];
}

export interface NavGroup {
  id: string;
  label: string;
  icon: string;
  sections: NavSection[];
}

// v2: prima si salvavano anche i gruppi aperti dalla navigazione; chiave nuova
// per ripartire con tutto chiuso.
export const SIDEBAR_GROUPS_KEY = 'utenzepa-sidebar-groups-v2';
// Nessun gruppo aperto finché l'utente non ne apre uno (si apre comunque
// quello della pagina corrente, senza salvarlo).
export const DEFAULT_OPEN_GROUPS: string[] = [];

export const TOP_LINKS: NavLink[] = [
  {label: 'Dashboard', icon: 'home', route: '/dashboard'},
  {label: 'Mappa', icon: 'map', route: '/map'},
];

export const BOTTOM_LINKS: NavLink[] = [
  {label: 'Guida', icon: 'help_outline', route: '/guida'},
];

export function buildNavGroups(isAdmin: boolean): NavGroup[] {
  return [
    {
      id: 'patrimonio', label: 'Patrimonio', icon: 'apartment', sections: [{links: [
        {label: 'Immobili', icon: 'apartment', route: '/building'},
        {label: 'Complessi', icon: 'domain', route: '/complexes'},
        {label: 'Impianti', icon: 'settings_input_component', route: '/plants'},
        {label: 'Contratti immobiliari', icon: 'real_estate_agent', route: '/utilizer-grant'},
        {label: 'Atti', icon: 'gavel', route: '/acts'},
      ]}],
    },
    {
      id: 'forniture', label: 'Utenze e forniture', icon: 'bolt', sections: [{links: [
        {label: 'Utenze', icon: 'bolt', route: '/utilities'},
        {label: 'Contratti di fornitura', icon: 'description', route: '/contracts'},
        {label: 'Convenzioni CONSIP', icon: 'handshake', route: '/consip-agreement'},
        {label: 'Fatture', icon: 'receipt_long', route: '/invoices'},
        {label: 'Soggetti terzi', icon: 'groups', route: '/third-parties'},
      ]}],
    },
    {
      id: 'bilancio', label: 'Bilancio', icon: 'account_balance_wallet', sections: [{links: [
        {label: 'Capitoli di spesa', icon: 'attach_money', route: '/budget-chapter'},
        {label: 'Impegni', icon: 'request_quote', route: '/commitments'},
        {label: 'Fabbisogno', icon: 'query_stats', route: '/forecast'},
      ]}],
    },
    {
      id: 'impostazioni', label: 'Impostazioni', icon: 'settings', sections: [
        {label: 'Anagrafiche', links: [
          {label: 'Tipologie immobili', icon: 'category', route: '/asset-nature'},
          {label: 'Funzioni immobili', icon: 'widgets', route: '/asset-function'},
          {label: 'Tipologie uso contatore', icon: 'sell', route: '/utility-types'},
          {label: 'Tipi di atto', icon: 'gavel', route: '/act-types'},
          {label: 'Destinazioni di spesa', icon: 'place', route: '/spending-destinations'},
        ]},
        {label: 'Sistema', links: [
          {label: 'Utenti e ruoli', icon: 'group', route: '/system-users'},
          {label: 'Log attività', icon: 'history', route: '/audit-log'},
          {label: 'Backup e manutenzione', icon: 'storage', route: '/backup-import'},
          {label: 'Import fatture', icon: 'mark_email_read', route: '/invoice-import'},
          // Solo Admin: le API rispondono 403 agli altri ruoli.
          ...(isAdmin ? [{label: 'Contabilità', icon: 'account_balance', route: '/accounting-import'}] : []),
          ...(isAdmin ? [{label: 'Avvisi e-distribuzione', icon: 'notifications_active', route: '/outage-notices'}] : []),
          {label: 'Branding', icon: 'palette', route: '/branding'},
        ]},
      ],
    },
  ];
}

export function groupForUrl(groups: NavGroup[], url: string): string | null {
  const path = pathOf(url);
  const group = groups.find(g => g.sections.some(s => s.links.some(
    l => path === l.route || path.startsWith(l.route + '/'))));
  return group?.id ?? null;
}

// Gruppo da aprire dopo una navigazione: solo se cambia la pagina (path),
// non sui cambi di query della stessa pagina (tab, filtri), così un gruppo
// chiuso a mano resta chiuso mentre si lavora sulla pagina.
export function groupToOpen(groups: NavGroup[], prevUrl: string | null, url: string): string | null {
  if (prevUrl !== null && pathOf(prevUrl) === pathOf(url)) {
    return null;
  }
  return groupForUrl(groups, url);
}

function pathOf(url: string): string {
  return url.split(/[?#]/)[0];
}

export function loadOpenGroups(storage: Pick<Storage, 'getItem'> | null): Set<string> {
  try {
    const raw = storage?.getItem(SIDEBAR_GROUPS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every(v => typeof v === 'string')) {
        return new Set(parsed);
      }
    }
  } catch {
    // storage non disponibile o JSON rovinato: default
  }
  return new Set(DEFAULT_OPEN_GROUPS);
}

export function saveOpenGroups(storage: Pick<Storage, 'setItem'> | null, open: Set<string>): void {
  try {
    storage?.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify([...open]));
  } catch {
    // storage pieno o negato: lo stato vale solo per questa sessione
  }
}
