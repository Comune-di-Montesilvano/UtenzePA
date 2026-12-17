# Costi e consumi per immobile e impianto — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tab «Costi e consumi» su scheda immobile e impianto: spesa del periodo dal/al, consumi per tipo con grafico mensile (fasce, kWh/€), tabella per contatore.

**Architecture:** Funzione pura `perimeterCosts` in `apis/spending/` che riusa `consumption-calculator` (giornaliero, fasce, serie mensile) e `chapter-utility-stats` (`lineShare`, `spendOnDays`, `monthWindows`); endpoint `GET /assets/:id/costs` e `GET /plants/:id/costs` nel `SpendingController`; componente Angular condiviso che riusa `app-consumption-chart`.

**Tech Stack:** NestJS 11 + TypeORM (MySQL 8), jest; Angular 22 + Material, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-costi-consumi-immobile-design.md`

## Global Constraints

- Branch `feat/perimeter-costs` da `main`; spec e piano committati lì.
- SQL solo con QueryBuilder in `spending.queries.ts` (regola ESLint `no-restricted-syntax`); righe da `validLines` (rifiutate e cancellate escluse).
- Sola lettura, nessun `@Roles` (come `assets/:id/spending`).
- `from`/`to` `AAAA-MM-GG` obbligatori, `from ≤ to`, durata ≤ 10 anni (3653 giorni), altrimenti 400; immobile/impianto inesistente o cancellato = 404.
- Utenza a costo zero (spesa del periodo = 0 **e** consumo del periodo = 0) esclusa da tutto.
- Canoni/righe senza utenza mai contati.
- Totale complessivo solo in €; unità per tipo da `CONSUMPTION_UNIT` (`kWh`, `Smc`, `m³`, INTERNET null); `hard_type` null = gruppo `OTHER` («Altro»), solo €.
- Consumo del periodo = giornaliero di `buildDailyConsumption` (reale + stime fornitore), mai le proiezioni.
- Frontend: numeri con `formatNumber`/`formatEuro`, date con `toIsoDate`, mai `toISOString()`; colori solo token; tab con `aria-label` = etichetta; `ChangeDetectionStrategy.Eager`.
- Jest sempre `--maxWorkers=2`; file `.ts` nuovi sotto watch: `rm -rf dist tsconfig.build.tsbuildinfo` + `docker restart utenzepa-api-1`.
- Guida aggiornata nella stessa PR, data in testa. Release v1.75.0.

## Review Focus

1. Utenza collegata sia all'immobile sia a un suo impianto → contata una volta, `via` mostra entrambi (Task 2, int-spec).
2. `to` oltre oggi → consumo e copertura solo fino a oggi, nessuna proiezione nei totali (Task 1).
3. Tipo con contatori con fasce e senza fasce → la parte senza fasce finisce in «non ripartito», somma barre = totale (Task 1).
4. Riga di fattura senza periodo o periodo che taglia `from` → intera sul suo giorno / pro rata (Task 1).
5. Utenza senza eventi di fornitura né `activated_on`, periodo di 10 anni → copertura parte dal primo dato, non dal `from` (Task 1).

---

### Task 1: Funzione pura `perimeterCosts`

**Files:**
- Modify: `backend/src/apis/utility-consumptions/consumption-calculator.ts` (`computeMonthlySeries`, ~442)
- Modify: `backend/src/apis/utility-consumptions/consumption-calculator.spec.ts`
- Create: `backend/src/apis/spending/perimeter-costs.ts`
- Test: `backend/src/apis/spending/perimeter-costs.spec.ts`

**Interfaces:**
- Consumes: `buildDailyConsumption`, `buildDailyBands`, `computeMonthlySeries`, `toDay`, `fromDay`, `MonthlyPoint`, `ConsumptionRecord` (consumption-calculator); `lineShare`, `spendOnDays`, `monthWindows`, `DayWindow`, `StatsLine` (chapter-utility-stats); `inChargeIntervals`, `activeIntervals`, `SupplyEventLike`, `DayInterval` (utility-supply/supply-state); `CONSUMPTION_UNIT`.
- Produces:
  - `computeMonthlySeries(daily, today, bandDaily = {}, fromMonth?: string /* 'AAAA-MM' */)` — se `fromMonth` è prima del primo mese calcolato, la serie parte da lì (mesi senza dati: actual 0, covered 0, niente stimato prima dell'ultimo dato, come oggi). Default invariato.
  - ```ts
    export type CostsHardType = HardTypeEnum | 'OTHER';
    export interface PerimeterUtilityInput {
      id: number; utility_code: string | null; type_name: string | null;
      hard_type: HardTypeEnum | null; cost_status: string | null;
      direct: boolean; plants: string[]; shared: boolean;
      activated_on: string | null;
      lines: StatsLine[]; consumptions: ConsumptionRecord[]; events: SupplyEventLike[];
    }
    export type CostsMonth = MonthlyPoint & { spend: number; meters_total?: number; meters_covered?: number };
    export interface PerimeterUtilityCosts {
      id; utility_code; type_name; cost_status; direct; plants; shared;
      spend: number; consumption: number | null; unit_cost: number | null; coverage: number | null;
      monthly: CostsMonth[];
    }
    export interface PerimeterTypeCosts {
      hard_type: CostsHardType; unit: string | null; spend: number; consumption: number | null;
      unit_cost: number | null; coverage: number | null; meters: number;
      monthly: CostsMonth[]; utilities: PerimeterUtilityCosts[];
    }
    export interface PerimeterCosts {
      from: string; to: string;
      total: { spend: number; utilities: number };
      monthly_spend: { month: string; by_type: Partial<Record<CostsHardType, number>> }[];
      types: PerimeterTypeCosts[];
      years: number[]; // anni con righe, decrescenti (scorciatoie)
    }
    export function perimeterCosts(utilities: PerimeterUtilityInput[], window: DayWindow, today: number): PerimeterCosts;
    ```
  - Ordine dei tipi: LIGHT, GAS, WATER, INTERNET, OTHER. Utenze nel tipo per spesa decrescente. Importi arrotondati a 2 decimali; `coverage` 0..1 a 3 decimali; `consumption`/`unit_cost`/`coverage` null per tipi senza unità.

Regole (dallo spec):
- spesa utenza = Σ `lineShare(line, window)`; spesa mensile = `lineShare` su ogni `monthWindows` della finestra del grafico.
- consumo = Σ giornaliero nei giorni `[window.start, min(window.end, today)]`; `unit_cost` = `spendOnDays(lines, giorni con consumo nella finestra, window) / consumo` (null se consumo 0).
- giorni a carico: intersezione della finestra (fino a oggi) con `inChargeIntervals(events)`; vuoto con `activeIntervals` non vuoto = 0 giorni; nessun evento = da `activated_on`, altrimenti primo giorno di dato, altrimenti primo giorno di riga. `coverage` = giorni con dato ∩ a carico / giorni a carico (null se 0 giorni).
- tipo: `coverage` = Σ giorni coperti / Σ giorni a carico; `unit_cost` = Σ spendOnDays / Σ consumo.
- serie per utenza = `computeMonthlySeries(daily, today, bands, fromMonth(window.start))` + `spend`; serie per tipo = unione dei mesi, somma di actual/estimated/bands/estimated_bands/spend, `days` del mese, `meters_total` = utenze con almeno un giorno a carico nel mese, `meters_covered` = quelle con `covered_days === days`, `covered_days` = `days` se `meters_covered === meters_total`, altrimenti min dei `covered_days`.
- esclusione costo zero prima di ogni somma; `total.utilities` = utenze rimaste.

- [ ] **Step 1: Crea il branch e committa spec e piano**

```bash
git checkout -b feat/perimeter-costs
git add docs/superpowers/specs/2026-12-17-costi-consumi-immobile-design.md docs/superpowers/plans/2026-12-17-costi-consumi-immobile.md
git commit -m "docs: costi e consumi per immobile, spec e piano"
```

- [ ] **Step 2: Test che falliscono**

In `consumption-calculator.spec.ts`:
- `computeMonthlySeries con fromMonth parte da quel mese`: daily solo 2026-11, today 2026-12-17, `fromMonth '2026-06'` → primo punto `month: '2026-06'`, `actual: 0, covered_days: 0, estimated: 0`; senza `fromMonth` primo punto `'2026-11'`.

In `perimeter-costs.spec.ts` (helper `utility(over)` con default LIGHT, diretta, senza righe/consumi/eventi; window 2026-01-01..2026-12-31, today = `toDay('2026-12-17')`):
- `spesa pro rata`: riga 1200 € periodo 2025-07-01..2026-06-30 (365 gg) → `spend` = round2(1200×181/365) = 595.07.
- `riga senza periodo conta sul giorno fattura`: 50 € `invoice_date 2026-03-10` → 50; `invoice_date 2025-12-31` → utenza esclusa (costo zero).
- `consumo solo fino a oggi, niente proiezioni`: window fino a 2027-06-30, periodo 2026-12-01..2026-12-10 consumo 100 → `consumption: 100`.
- `fasce e non ripartito`: due LIGHT nello stesso mese, una con F1 60/F2 40 (totale 100), l'altra totale 50 senza fasce → mese del tipo `actual 150`, `bands {F1: 60, F2: 40}`.
- `coverage dal primo dato senza eventi`: window 2017-01-01..2026-12-31, consumi dal 2026-01-01 al 2026-12-17 completi → `coverage: 1`.
- `coverage con eventi`: ACTIVATION effettiva 2026-07-01 → giorni a carico dal 2026-07-01; dati 2026-07-01..2026-09-30 → coverage = 92/170 (3 decimali).
- `costo zero esclusa`: INTERNET senza righe → `types` senza INTERNET, `total.utilities` non la conta.
- `hard_type null va in OTHER`: riga 30 € → tipo `OTHER`, `unit: null`, `consumption: null`.
- `meters_covered`: due contatori, uno coperto tutto novembre, l'altro metà → mese 2026-11 `meters_total 2, meters_covered 1, covered_days 15`.
- `totale = somma dei tipi` e `monthly_spend` con `by_type.LIGHT` e `by_type.WATER`.

- [ ] **Step 3: Verifica che falliscano**

Run: `docker exec utenzepa-api-1 pnpm exec jest src/apis/spending/perimeter-costs.spec.ts src/apis/utility-consumptions/consumption-calculator.spec.ts --maxWorkers=2`
Expected: FAIL (`perimeterCosts` non esiste, `fromMonth` ignorato).

- [ ] **Step 4: Implementa `fromMonth` in `computeMonthlySeries` e `perimeterCosts` in `perimeter-costs.ts`**

`fromMonth`: `start = Math.min(start, offset di fromMonth)`. Commento di testa in italiano come gli altri file puri.

- [ ] **Step 5: Verifica che passino**

Stesso comando. Expected: PASS, nessun test esistente di `consumption-calculator.spec.ts` rotto.

- [ ] **Step 6: Commit**

```bash
git add backend/src/apis/utility-consumptions/consumption-calculator.ts backend/src/apis/utility-consumptions/consumption-calculator.spec.ts backend/src/apis/spending/perimeter-costs.ts backend/src/apis/spending/perimeter-costs.spec.ts
git commit -m "feat(spending): perimeter costs pure calculation"
```

### Task 2: Query, service ed endpoint

**Files:**
- Modify: `backend/src/apis/spending/spending.queries.ts`
- Modify: `backend/src/apis/spending/spending.service.ts`
- Modify: `backend/src/apis/spending/spending.controller.ts`
- Create: `backend/src/apis/spending/dto/costs-period.dto.ts` (+ `costs-period.dto.spec.ts`)
- Test: `backend/src/apis/spending/perimeter-costs.int-spec.ts`

**Interfaces:**
- Consumes: Task 1 `perimeterCosts`, `PerimeterUtilityInput`, `PerimeterCosts`; `toEventLike` (`utility-supply/supply-reconcile.service`); fixture `insertUtility`, `insertPlant`, `insertInvoice`, `insertInvoiceLine`, `insert`.
- Produces:
  - `assetPerimeter(m, assetId): Promise<Row[]>` e `plantPerimeter(m, plantId): Promise<Row[]>` — righe `id, utility_code, type_name, hard_type, cost_status, activated_on, direct (0/1), plant_name (null o nome), shared (0/1)`, una per coppia utenza–via; il service le raggruppa per id. Immobile: `utility_assets` ∪ `plant_assets`→`plants (deleted=0)`→`utility_plants`; `shared` = utenza collegata (direttamente o tramite impianto) a un altro immobile. Impianto: `utility_plants`, `shared` = collegata anche ad altri impianti o immobili.
  - `perimeterLines(m, ids, start, end)` = `validLines` + `il.utility_id_fk IN`, campi di `StatsLine` + `utility_id`, filtrate per sovrapposizione col periodo (data fattura o periodo riga).
  - `perimeterConsumptions(m, ids)` = come `utilityConsumptions` + `consumption_f0..f3` e `superseded` non serve (lo calcola `buildDailyConsumption`).
  - `perimeterLineYears(m, ids)` = come `utilityLineYears`.
  - eventi: `UtilitySupplyEvent` non cancellati delle utenze, via repository/QueryBuilder in `spending.queries.ts`.
  - `SpendingService.assetCosts(id, from, to): Promise<PerimeterCosts>`, `plantCosts(id, from, to)`; 404 (`NotFoundException`) se l'immobile/impianto non esiste o è cancellato.
  - `CostsPeriodDto { from: string; to: string }` con `@DateOnly()` e controllo `from ≤ to` e ≤ 3653 giorni → 400 `BadRequestException('Periodo non valido')`.
  - Rotte: `@Get('assets/:id/costs')`, `@Get('plants/:id/costs')`, `@Query() dto: CostsPeriodDto`.

- [ ] **Step 1: Test che falliscono**

`costs-period.dto.spec.ts`: `from` dopo `to` → errore; 11 anni → errore; `2026-01-01`/`2026-12-31` → ok.

`perimeter-costs.int-spec.ts` (`resetTables` su `invoice_lines, invoices, utility_consumptions, utility_supply_events, utility_plants, plant_assets, utility_assets, plants, utilities, assets`; immobile inserito con `insert(ds, 'assets', {...authored, asset_name: 'Prova'})` o fixture equivalente da aggiungere):
- `utenza diretta e tramite impianto contata una volta`: U1 diretta, U2 su impianto dell'immobile, U3 diretta e sullo stesso impianto; una riga 100 € ciascuna nel 2026 → `total.utilities 3`, `total.spend 300`, U3 `direct: true`, `plants: ['Impianto…']`.
- `shared`: U1 collegata anche a un altro immobile → `shared: true`.
- `impianto cancellato non porta utenze`.
- `fattura rifiutata esclusa`.
- `plantCosts` conta solo le utenze dell'impianto.
- `immobile cancellato → NotFoundException`.

- [ ] **Step 2: Verifica che falliscano**

Run: `docker exec utenzepa-api-1 pnpm exec jest src/apis/spending/dto/costs-period.dto.spec.ts --maxWorkers=2` e `docker exec -e MYSQL_DB=utenzepa_it utenzepa-api-1 pnpm run test:int`
Expected: FAIL (DTO e metodi mancanti).

- [ ] **Step 3: Implementa query, DTO, service, rotte**

Service: carica perimetro → raggruppa per id → righe, consumi, eventi in 3 query `IN` → `perimeterCosts(inputs, {start: toDay(from), end: toDay(to)}, todayDay())`; `years` da `perimeterLineYears`. Perimetro vuoto = risposta con `types: []`, niente query successive.

- [ ] **Step 4: Verifica che passino**

Stessi comandi + `docker exec utenzepa-api-1 pnpm run lint:ci` (filtrare `␍`). Expected: PASS, nessun errore lint.

- [ ] **Step 5: Smoke sul cimitero**

`rm -rf dist tsconfig.build.tsbuildinfo` + `docker restart utenzepa-api-1`; utente temporaneo (vedi `docs/claude/testing-e2e.md`), `GET /api/v1/assets/1998/costs?from=2025-12-17&to=2026-12-17`: tipi LIGHT (4 contatori) e WATER (4), niente INTERNET. Eliminare l'utente temporaneo e le sue righe di accesso.

- [ ] **Step 6: Commit**

```bash
git add backend/src/apis/spending/spending.queries.ts backend/src/apis/spending/spending.service.ts backend/src/apis/spending/spending.controller.ts backend/src/apis/spending/dto/costs-period.dto.ts backend/src/apis/spending/dto/costs-period.dto.spec.ts backend/src/apis/spending/perimeter-costs.int-spec.ts
git commit -m "feat(spending): GET assets/:id/costs and plants/:id/costs"
```

### Task 3: Componente condiviso «Costi e consumi»

**Files:**
- Modify: `frontend/src/app/pages/spending/spending.model.ts`, `spending.service.ts`
- Modify: `frontend/src/app/pages/utilities/consumptions/consumption-chart.component.ts`
- Create: `frontend/src/app/pages/spending/perimeter-costs.helpers.ts` (+ `.spec.ts`)
- Create: `frontend/src/app/pages/spending/perimeter-costs-tab.component.ts`

**Interfaces:**
- Consumes: risposta `PerimeterCosts` di Task 2 (tipi gemelli nel model, stessi nomi di campo).
- Produces:
  - `SpendingService.costs(kind: 'asset' | 'plant', id: number, from: string, to: string): Observable<PerimeterCosts>`.
  - `ConsumptionChartComponent`: nuovo `@Input() highlight: {from: string; to: string} | null` (mesi `AAAA-MM` compresi disegnati con un rettangolo di sfondo `var(--app-hover)` o token equivalente, dietro le barre) e `@Input() meterCounts = false` (tooltip aggiunge «n/m contatori coperti» da `meters_covered`/`meters_total` del punto).
  - Helper: `last12Months(today: Date): {from: string; to: string}`, `yearPeriod(y: number)`, `spendPoints(monthly: CostsMonth[]): MonthlyPoint[]` (actual = spend, covered_days = days, niente fasce/stimato), `typeLabel(t: CostsHardType)` (Luce, Gas, Acqua, Connettività, Altro), `coverageWarning(c: number | null): boolean` (< 0.6).
  - `PerimeterCostsTabComponent` selector `app-perimeter-costs-tab`, input `kind`, `id`; output `(openUtility)` con l'id.

- [ ] **Step 1: Test che falliscono** (`perimeter-costs.helpers.spec.ts`)
- `last12Months(new Date(2026, 11, 17))` → `{from: '2025-12-18', to: '2026-12-17'}`.
- `yearPeriod(2025)` → `{from: '2025-01-01', to: '2025-12-31'}`.
- `spendPoints([{month: '2026-01', spend: 10, actual: 99, bands: {F1: 1}, …}])` → `[{month: '2026-01', actual: 10, estimated: 0, covered_days: days, days}]` senza `bands`.
- `coverageWarning(0.59)` true, `(0.6)` false, `(null)` false.

- [ ] **Step 2: Verifica che falliscano**

Run: `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng test --watch=false --include=src/app/pages/spending/perimeter-costs.helpers.spec.ts"`
Expected: FAIL.

- [ ] **Step 3: Implementa helper, input del grafico, componente**

Layout (dallo spec): riga Dal/Al (datepicker) + pulsanti «Ultimi 12 mesi» e anni di `years`; riquadro Totale (€, n. utenze, grafico `monthly_spend` impilato per tipo con colori `--type-*`: SVG semplice nel componente, stesse dimensioni del grafico consumi); riquadri per tipo cliccabili (€ · consumo unità · €/unità · contatori · copertura con avviso < 60 %); dettaglio del tipo selezionato: selettore «Tutti»/contatore, `mat-button-toggle` unità/€ (solo € per INTERNET/OTHER), `app-consumption-chart` con `highlight` del periodo e `meterCounts` su «Tutti», tabella `app-simple-table` (codice, tipo, via = «Diretta» e/o nomi impianti, stato, €, consumo, €/unità, copertura, icona `share` con tooltip «Collegata anche ad altri immobili: spesa contata intera»); clic riga = `openUtility`. Caricamento al cambio periodo con `switchMap`.

- [ ] **Step 4: Verifica che passino**

Stesso comando + `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng test --watch=false --include=src/app/pages/utilities/consumptions/consumption-chart.component.spec.ts"`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/pages/spending/spending.model.ts frontend/src/app/pages/spending/spending.service.ts frontend/src/app/pages/utilities/consumptions/consumption-chart.component.ts frontend/src/app/pages/spending/perimeter-costs.helpers.ts frontend/src/app/pages/spending/perimeter-costs.helpers.spec.ts frontend/src/app/pages/spending/perimeter-costs-tab.component.ts
git commit -m "feat(spending): costi e consumi tab component"
```

### Task 4: Tab nelle schede, Riepilogo immobile, guida

**Files:**
- Modify: `frontend/src/app/pages/assets/asset-edit-dialog.component.html` (tab dopo «Impianti», ~410–427; blocco Riepilogo ~154–165) e `.ts` (~156–160, ~321)
- Modify: `frontend/src/app/pages/plants/plant-edit-dialog.component.html` (tab dopo «Verifiche») e `.ts`
- Modify: `frontend/src/app/core/...` mappa `GUIDA_PER_PAGINA` solo se serve un'ancora nuova
- Modify: `frontend/public/guida/guida.md`

**Interfaces:**
- Consumes: Task 3 `app-perimeter-costs-tab`, `SpendingService.costs`, `last12Months`.

- [ ] **Step 1: Scheda immobile**

`<mat-tab aria-label="Costi e consumi" [disabled]="isNew">`, `app-tab-label icon="query_stats" label="Costi e consumi"`, contenuto in `<ng-template matTabContent>` (caricato alla prima apertura), `(openUtility)` → stessa apertura della scheda utenza già usata dal tab Utenze. Riepilogo: il blocco «Spesa da fatture» diventa una riga «Ultimi 12 mesi: {{ eur(total) }} — <a (click)="goTo('Costi e consumi')">Costi e consumi</a>» con `SpendingService.costs('asset', id, ...last12Months(new Date()))`; tolti `assetSpending` e l'uso di `SpendingService.asset`. Se `asset()`/`AssetSpending` non hanno altri usi (grep in `frontend/src`), rimuoverli insieme a `GET /assets/:id/spending`, `forAsset`, `assetYears`, `sharedUtilities` e ai loro test.

- [ ] **Step 2: Scheda impianto**

Stesso tab dopo «Verifiche», `kind="plant"`, disabilitato su impianto nuovo.

- [ ] **Step 3: Guida**

Nuova sezione `### Vedere costi e consumi di un immobile o impianto` dopo «Registrare i consumi di un'utenza»: cosa conta (utenze dirette e tramite impianto, utenze a costo zero nascoste, canoni del contratto esclusi), periodo dal/al e scorciatoie, totale solo in €, interruttore unità/€, copertura e stime tratteggiate, utenze condivise contate intere. Data in testa aggiornata. Voce in `GUIDA_PER_PAGINA` non serve (stesso «?» della pagina).

- [ ] **Step 4: Verifica build e browser**

Run: `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng build --configuration production"` e `docker exec utenzepa-frontend-1 sh -c "node scripts/check-guida.mjs"`. Expected: build ok (budget 3,2 MB), guida ok.
Playwright (viewport 1500×950) su `/building?selectedId=1998`: tab «Costi e consumi», tipi Luce e Acqua, interruttore kWh/€, periodo 2025, tabella con 4 contatori acqua; screenshot in `.playwright-mcp/`. Utente temporaneo eliminato dopo.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/pages/assets/asset-edit-dialog.component.html frontend/src/app/pages/assets/asset-edit-dialog.component.ts frontend/src/app/pages/plants/plant-edit-dialog.component.html frontend/src/app/pages/plants/plant-edit-dialog.component.ts frontend/public/guida/guida.md
git commit -m "feat(assets): costi e consumi tab on asset and plant sheets"
```
(aggiungere i file backend/frontend rimossi nello Step 1 se toccati)

### Task 5: Rilascio v1.75.0

**Files:**
- Modify: `publiccode.yml` (`softwareVersion: "v1.75.0"`, `releaseDate: "2026-12-17"`)
- Create: `docs/releases/v1.75.0.md` (modello `docs/releases/README.md`, `### Sicurezza` non vuota)
- Modify: `CLAUDE.md` (una voce sotto Dominio: endpoint, perimetro, regole costo zero/canoni, componente)

- [ ] **Step 1: Bump, note, CLAUDE.md; commit**
- [ ] **Step 2: Push e PR** (`gh pr create`, corpo con riepilogo e `🤖 Generated with [Claude Code](https://claude.com/claude-code)`)
- [ ] **Step 3: CI verde → `gh pr merge N --auto`**
- [ ] **Step 4: Dopo il merge: `git checkout main && git pull`, `git tag -a v1.75.0 -m "v1.75.0"`, `git push origin v1.75.0`**
