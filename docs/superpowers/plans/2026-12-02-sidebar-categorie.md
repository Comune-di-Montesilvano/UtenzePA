# Menu laterale a categorie collassabili — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sostituire l'elenco piatto del menu laterale con categorie collassabili che ricordano lo stato e si aprono sulla pagina corrente.

**Architecture:** Modello del menu e logica pura (gruppo della rotta, stato salvato) in un file a sé `sidebar-menu.ts`, testato con Vitest; il componente esistente `SidebarComponent` lo usa e ascolta `Router.events` per aprire il gruppo della pagina.

**Tech Stack:** Angular 22 standalone, Angular Material icon/menu, Vitest (jsdom), SCSS con token `light-dark()`.

**Spec:** `docs/superpowers/specs/2026-12-02-sidebar-categorie-design.md`

## Global Constraints

- Solo token colore esistenti (`--app-*`) o `light-dark(<attuale>, <scuro>)`; niente esadecimali nuovi.
- `ChangeDetectionStrategy.Eager` esplicito sul componente (già presente).
- Chiave `localStorage`: `utenzepa-sidebar-groups`, valore JSON `string[]` degli id dei gruppi aperti.
- Default al primo accesso: aperti `patrimonio` e `forniture`, chiusi `bilancio` e `impostazioni`.
- «Contabilità» solo per `role === 'Admin'` (come oggi).
- Guida aggiornata nella stessa PR con data in testa (`_Ultimo aggiornamento: 2026-12-02_`).
- Animazione disattivata con `prefers-reduced-motion: reduce`.

## Review Focus

- `localStorage` con JSON corrotto o non array → si usano i default, nessun errore.
- `localStorage` non disponibile (eccezione su get/set) → menu funzionante coi default.
- URL con figli/query (`/utilities?selectedId=5`, `/forecast?type=LIGHT`) → gruppo trovato lo stesso.
- Rotta che non sta in nessun gruppo (`/dashboard`, `/guida`, `/login`) → nessun gruppo aperto in più, nessun indicatore.
- Gruppo chiuso a mano mentre si è su una sua pagina → resta chiuso (si riapre solo navigando verso una sua pagina).

---

### Task 1: Modello del menu e logica pura

**Files:**
- Create: `frontend/src/app/comp/sidebar/sidebar-menu.ts`
- Test: `frontend/src/app/comp/sidebar/sidebar-menu.spec.ts`

**Interfaces:**
- Produces:
  - `interface NavLink { label: string; icon: string; route: string }`
  - `interface NavSection { label?: string; links: NavLink[] }` (label = sottotitolo visivo, es. «Anagrafiche»)
  - `interface NavGroup { id: string; label: string; icon: string; sections: NavSection[] }`
  - `const SIDEBAR_GROUPS_KEY = 'utenzepa-sidebar-groups'`
  - `const DEFAULT_OPEN_GROUPS: string[] = ['patrimonio', 'forniture']`
  - `function buildNavGroups(isAdmin: boolean): NavGroup[]` — gruppi e voci esattamente come nello spec (id `patrimonio`, `forniture`, `bilancio`, `impostazioni`; Impostazioni con sezioni `Anagrafiche` e `Sistema`; rotte riprese da `menu` attuale in `sidebar.component.ts`).
  - `const TOP_LINKS: NavLink[]` (Dashboard `/dashboard`, Mappa `/map`) e `const BOTTOM_LINKS: NavLink[]` (Guida `/guida`).
  - `function groupForUrl(groups: NavGroup[], url: string): string | null` — id del gruppo con una voce la cui rotta coincide col path dell'URL (senza query/fragment) o ne è prefisso seguito da `/`.
  - `function loadOpenGroups(storage: Pick<Storage, 'getItem'> | null): Set<string>` — default se assente, illeggibile, non array di stringhe, o se `getItem` lancia.
  - `function saveOpenGroups(storage: Pick<Storage, 'setItem'> | null, open: Set<string>): void` — ignora eccezioni.

- [ ] **Step 1: Test che falliscono** in `sidebar-menu.spec.ts`:
  - `buildNavGroups(false)` non contiene `/accounting-import`; `buildNavGroups(true)` sì, nella sezione `Sistema`.
  - `buildNavGroups(true).map(g => g.id)` = `['patrimonio', 'forniture', 'bilancio', 'impostazioni']`; le rotte di `forniture` = `['/utilities', '/contracts', '/consip-agreement', '/invoices', '/third-parties']`; `bilancio` = `['/budget-chapter', '/commitments', '/forecast']`.
  - `groupForUrl(g, '/utilities?selectedId=5')` = `'forniture'`; `'/forecast?type=LIGHT'` = `'bilancio'`; `'/building/12'` = `'patrimonio'`; `'/dashboard'` = `null`; `'/utilities-x'` = `null`.
  - `loadOpenGroups(null)` e `getItem → null`, `'not json'`, `'{"a":1}'`, getItem che lancia → `new Set(DEFAULT_OPEN_GROUPS)`; `'["bilancio"]'` → `Set(['bilancio'])`; `'[]'` → set vuoto.
  - `saveOpenGroups` scrive `JSON.stringify([...open])` sulla chiave; con `setItem` che lancia non propaga.
- [ ] **Step 2:** `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng test --watch=false --include=src/app/comp/sidebar/sidebar-menu.spec.ts"` → FAIL (modulo mancante).
- [ ] **Step 3:** Implementa `sidebar-menu.ts` con le firme sopra.
- [ ] **Step 4:** Stesso comando → PASS.
- [ ] **Step 5:** Commit `feat(sidebar): navigation groups model` con i due file.

### Task 2: Componente, template, stili, guida

**Files:**
- Modify: `frontend/src/app/comp/sidebar/sidebar.component.ts`
- Modify: `frontend/src/app/comp/sidebar/sidebar.component.html`
- Modify: `frontend/src/app/comp/sidebar/sidebar.components.scss`
- Modify: `frontend/public/guida/guida.md` (data in testa; riga 23 «Ogni voce del menu…»: aggiungi che le voci sono raccolte in Patrimonio, Utenze e forniture, Bilancio, Impostazioni, si aprono/chiudono con un clic, il menu ricorda quali erano aperte e apre da solo quella della pagina; riga 137 «(menu, dopo **Impegni**)» → «(menu **Bilancio**, dopo **Impegni**)»)

**Interfaces:**
- Consumes: tutto il Task 1.
- Produces (componente): `groups: NavGroup[]`, `openGroups: Set<string>`, `activeGroupId: string | null`, `toggleGroup(id: string): void`, `isOpen(id: string): boolean`.

- [ ] **Step 1:** Nel componente: rimuovi `MenuItem`, `menu`, `toggleSubmenu`, `onSubmenuItemClick`, `onMainItemClick`. Inizializza `openGroups = loadOpenGroups(safeLocalStorage)`; su `NavigationEnd` (sottoscrizione con `takeUntilDestroyed`) e all'avvio con `router.url`: `activeGroupId = groupForUrl(...)`, se non null e chiuso → aggiungi, salva. `toggleGroup` alterna e salva.
- [ ] **Step 2:** Template: `TOP_LINKS` come oggi; per ogni gruppo un `<button type="button" class="group-header" [attr.aria-expanded]="isOpen(g.id)" [attr.aria-controls]="'nav-' + g.id">` con icona, label, indicatore (`span.group-active-dot`, `aria-hidden`, solo se `!isOpen(g.id) && activeGroupId === g.id`) e chevron `expand_more` ruotato; sotto `<ul [id]="'nav-' + g.id">` reso solo se aperto, con sottotitoli di sezione (`li.sidebar-group-label`) e link (`routerLinkActive="active-link"`, `exact: false` così `/building/12` resta evidenziato); divisore prima di Impostazioni; poi `BOTTOM_LINKS`. Meta, Tema, Esci invariati.
- [ ] **Step 3:** SCSS: rimuovi `.has-submenu`, `.arrow`, `.submenu`; aggiungi `.group-header` (stesso padding/tipografia di `.menu-item`, sfondo trasparente, bordo nullo, larghezza piena, focus visibile con `outline` su `var(--app-…)` già usato per il focus), chevron con `transition: transform 150ms` ruotato di 180° se aperto, voci dei gruppi rientrate (padding-left 28px), `.group-active-dot` 8px tondo col colore di `.active-link`, `@media (prefers-reduced-motion: reduce)` senza transizioni.
- [ ] **Step 4:** Build e lint: `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng build --configuration production"` (include `check-guida`) → nessun errore; `docker exec utenzepa-frontend-1 sh -c "pnpm run lint"` → nessun errore nuovo.
- [ ] **Step 5:** Verifica nel browser (Playwright, viewport 1500×950, utente temporaneo come in `docs/claude/testing-e2e.md`): `/utilities?selectedId=…` apre «Utenze e forniture»; chiudi «Patrimonio», ricarica → resta chiuso; chiudi «Utenze e forniture» stando su `/utilities` → pallino visibile; tab da tastiera sull'intestazione + Invio alterna; tema scuro leggibile. Screenshot in `.playwright-mcp/`.
- [ ] **Step 6:** Commit `feat(sidebar): collapsible navigation groups` con i quattro file.
