# Fabbisogno per tipo di utenza — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** pagina Spesa → Fabbisogno, un tab per tipo di utenza, che dice se quest'anno bastano i soldi e cosa fare l'anno dopo (spostare o chiedere), al posto del fabbisogno della convenzione.

**Architecture:** funzioni pure nuove in `backend/src/apis/spending/chapter-forecast.ts` (riusano le parti generiche di `agreement-forecast.ts`, che poi si elimina); modulo `backend/src/apis/forecast/` con cache per capitolo ed esercizio, impostazioni per tipo, coda di ricalcolo e cron; segnalazioni lette dalla cache; pagina Angular `pages/forecast/` caricata in lazy loading.

**Tech Stack:** NestJS 11, TypeORM/MySQL 8, Angular 22 + Material, jest (backend), Vitest (frontend).

**Spec:** `docs/superpowers/specs/2026-11-30-fabbisogno-per-tipo-design.md` (approvata 2026-11-30).

## Global Constraints

- Branch `feat/fabbisogno-per-tipo`, rilascio **v1.63.0** (minor, migration).
- SQL a mano solo in file `*.sql.ts` con il motivo nel commento; letture in `forecast.queries.ts` con QueryBuilder (regola ESLint `no-restricted-syntax`).
- `invalidWhereValuesBehavior = 'throw'`: mai `undefined` in una where object-criteria.
- Errori sempre 400 con messaggio italiano, mai 409.
- Scritture di sistema: nessun audit, `update_date` di altre entità invariata.
- Date `'AAAA-MM-GG'` = giorno; giorno di oggi = `todayDay()` (Roma).
- Nessun dato dell'ente nel codice (capitoli, nomi, prezzi).
- Fatture: `NOT_REJECTED_SQL` e `NOT_OFFSET_SQL` in ogni query che legge `invoices`.
- jest sempre `--maxWorkers=2`, solo i file toccati; suite intera = CI.
- Sorgenti CRLF: modifiche con Edit o Python `newline=''`, mai `sed -i`.
- File `.ts` nuovi sotto watch: `rm -rf dist tsconfig.build.tsbuildinfo` + `docker restart utenzepa-api-1`.
- Migration scritte in uno scratch path e spostate in `src/database/migrations/` solo a contenuto finale; poi `schema:log` pulito sulle tabelle toccate e ciclo up → down → up.
- Guida operatori aggiornata nella stessa PR, data in testa; `node scripts/check-guida.mjs` verde.
- Bundle iniziale frontend vicino a 3 MB: la pagina nuova con `loadComponent`.
- Commit con hook husky in background; mai `--no-verify`; mai `git add .`.

## Review Focus

1. **Utenza con righe con e senza periodo nello stesso anno** (acqua): fatturato contato una volta, previsto mai negativo.
2. **Capitolo senza assestato o senza stanziamento dell'anno dopo**: la riga resta, il confronto usa l'assestato dell'anno in corso o risulta «stanziamento mancante», nessun crash né NaN.
3. **Tipo con un solo capitolo che manca e nessuno che avanza**: esito «mancano X», X = variazione, nessuno spostamento.
4. **Impegno in eccesso su capitolo che cede**: la proposta di riduzione nomina un impegno con rimanenza sufficiente e non riduce sotto zero.
5. **Ricalcolo concorrente** (notte + `onReconciled` + pulsante): un giro alla volta, la cache non resta vuota a metà (sostituzione in transazione).

---

### Task 1: Funzioni pure del fabbisogno per capitolo

**Files:**
- Create: `backend/src/apis/spending/chapter-forecast.ts`
- Create: `backend/src/apis/spending/chapter-forecast.spec.ts`
- Modify: `backend/src/apis/spending/agreement-forecast.ts` (solo export delle funzioni da riusare; il file sparisce nel Task 6)

**Interfaces:**
- Consumes: da `agreement-forecast.ts` `consumptionTrend`, `sameDayLastYear`, `proposedPrice`, `SHORTFALL_MIN_*`, `MIN_ALERT_COVERAGE`; da `chapter-utility-stats.ts` `lineShare`, `StatsLine`; `buildDailyConsumption`, `toDay`, `fromDay`; `activeIntervals`/`holderIntervals`/`subtractIntervals`.
- Produces:
  - `type ForecastSource = 'history' | 'annual' | 'spend' | 'bills' | 'none'`
  - `interface FcUtility { id; utility_code; hard_type: HardTypeEnum | null; chapter_id: number | null; estimated_annual_consumption: number | null; lines: StatsLine[]; consumptions: ConsumptionRecord[]; events: SupplyEventLike[] }`
  - `interface FcUtilityYear { year; billed; expected; days; good_days; source: ForecastSource; unit_price: number | null }`
  - `utilityYears(u: FcUtility, ctx: { today: number; years: number[]; trend: number; price: number | null }): FcUtilityYear[]`
  - `chargeIntervals(events)` (spostata qui, esportata)
  - `isBillsUtility(lines: StatsLine[], today: number): boolean` — più di metà dell'importo degli ultimi 12 mesi da righe senza periodo
  - `billsYear(lines: StatsLine[], today: number): number` — bolletta mediana (per data fattura) × bollette all'anno (frequenza osservata negli ultimi 24 mesi, 4 se < 2 bollette)
  - `dailySpendDated(lines, today): number | null` — come `dailySpend` ma senza righe senza periodo
  - `chapterType(chapterHardType: HardTypeEnum | null, utilityTypes: HardTypeEnum[]): HardTypeEnum | 'MIXED' | null`
  - `interface FcChapterYear { chapter_id; year; utilities; billed; expected; coverage }` e `aggregate(rows: {chapter_id; years: FcUtilityYear[]}[]): FcChapterYear[]`
  - `interface FcCommitment { id; label; chapter_id; remaining: number; supply_linked: boolean }`
  - `interface FcBalanceInput { chapter_id; expected; remaining; to_commit: number | null; commitments: FcCommitment[] }`
  - `interface FcAction { chapter_id; commit: number; moves_in: { from: number; amount: number; reduce: { commitment_id: number; amount: number }[] }[]; variation: number }`
  - `currentYearPlan(rows: FcBalanceInput[]): { balance: number; status: 'ok' | 'short' ; actions: FcAction[]; totals: { commit: number; move: number; move_from_commitments: number; variation: number } }`
  - `nextYearPlan(rows: { chapter_id; expected: number; budget: number | null }[], increasePct: number): { balance; status; moves: { from; to; amount }[]; extra: number; free: number }`
  - `alertOf(missing: number, base: number, coverage: number): 'short' | 'insufficient_data' | null` (soglie della v1.56.0)

- [ ] **Step 1: test che falliscono** in `chapter-forecast.spec.ts`, uno per comportamento, con valori numerici esatti:
  - `utilityYears`: giorno fatturato = quota della riga; giorno futuro con storico = consumo anno prima × trend × prezzo; senza storico con presunto annuo; sola spesa (`source: 'spend'`) che ignora le righe senza periodo; nessun dato = `none`, expected 0; cessazione con `effective_on` futura ferma il previsto da quel giorno; voltura a terzo esclude i giorni.
  - utenza «a bollette»: bollette 2025-03 17.284, 2025-06 3.538, 2025-09 3.835, 2025-12 3.835, 2026-03 3.900 con today = 2026-11-30 → `billsYear` = 4 × mediana; previsto 2026 = max(anno − fatturato 2026, 0); anno dopo = anno intero; `source: 'bills'`.
  - riga senza periodo in un'utenza «a giorni» (minoranza dell'importo): entra nel `billed` dell'anno della fattura, non riduce né aumenta il previsto.
  - `chapterType`: hard_type del capitolo vince; null + utenze di un tipo → quel tipo; null + due tipi → `'MIXED'`; nessuna utenza → null.
  - `currentYearPlan`: capitolo A manca 5.000 con 2.000 da impegnare, B avanza 1.000 non impegnato + 4.000 di impegno in eccesso (impegni b1 rimanenza 3.000, b2 rimanenza 2.500) → A: commit 2.000, move da B 3.000 di cui 1.000 non impegnato e 2.000 riduzione su b1 (rimanenza più alta), variation 0; totali coerenti; saldo tipo ≥ 0 → `status: 'ok'`.
  - `currentYearPlan`: un solo capitolo che manca 3.000 senza da impegnare → variation 3.000, `status: 'short'`, balance −3.000.
  - `currentYearPlan`: mancanza sotto soglia (150 €) → nessuna azione.
  - `nextYearPlan`: budget null → riga esclusa dagli spostamenti e contata in `extra`; aumento 10 % applicato a expected; avanzi e mancanze compensati → `moves` e `extra: 0`, `free` = avanzo residuo.

- [ ] **Step 2:** `docker exec utenzepa-api-1 pnpm exec jest src/apis/spending/chapter-forecast.spec.ts --maxWorkers=2` → FAIL (modulo mancante).

- [ ] **Step 3:** implementare in `chapter-forecast.ts`. Giorni: per ogni anno di `years`, ogni giorno è fatturato (somma dei `lineShare` delle righe con periodo che lo coprono) o, se a carico del Comune (`chargeIntervals`) e non fatturato, previsto con il costo della via scelta (stessa precedenza di `expectedDayCost`, che qui usa `dailySpendDated`). Utenza «a bollette»: salta i giorni, usa `billsYear`. Copertura = giorni fatturati + giorni previsti da `history`/`annual` sul totale dei giorni contati. `currentYearPlan`: saldo per capitolo = remaining + (to_commit ?? 0) − expected; mancanze in ordine decrescente coperte prima da `to_commit` proprio, poi greedy dai capitoli con avanzo (prima il non impegnato, poi l'impegno in eccesso ridotto sugli impegni del donatore per rimanenza decrescente), resto = variation. Arrotondamenti a 2 decimali come `round2` di `agreement-forecast.ts`.

- [ ] **Step 4:** stesso comando → PASS. Poi `pnpm exec jest src/apis/spending --maxWorkers=2` → PASS (nessuna regressione su `agreement-forecast.spec.ts`).

- [ ] **Step 5:** commit `feat(forecast): pure chapter forecast by utility type`.

### Task 2: Tabelle nuove (cache e impostazioni per tipo)

**Files:**
- Create: `backend/src/apis/forecast/entity/chapter-forecast.entity.ts` (`chapter_forecasts`: `id`, `budget_chapter_id_fk` int null, `hard_type` varchar(10) — tipo del tab o `MIXED`, null per «senza capitolo» = tab per tipo dell'utenza —, `fiscal_year`, `utilities`, `billed` dec(14,2), `expected` dec(14,2), `coverage` dec(5,4), `computed_at` timestamp; indice (`fiscal_year`, `hard_type`); FK capitolo `ON DELETE CASCADE`)
- Create: `backend/src/apis/forecast/entity/forecast-setting.entity.ts` (`forecast_settings`: `hard_type` varchar(10) unico, `unit_price` dec(12,6) null, `increase_pct` dec(6,2) null, `updated_by_user_id` int null, `update_date`)
- Create: `backend/src/database/migrations/1797100000000-ChapterForecast.ts`: crea le due tabelle; copia in `forecast_settings` per ogni `hard_type` il `unit_price` di `consip_agreement_prices` con `update_date` più recente; `down` le elimina.

- [ ] **Step 1:** scrivere entity e migration (scratch path, poi `src/database/migrations/`), generare con `migration:generate` per confronto e tenere solo gli statement di queste tabelle.
- [ ] **Step 2:** `rm -rf dist tsconfig.build.tsbuildinfo` + `docker restart utenzepa-api-1`; verificare la riga in `migrations`; `schema:log` senza statement su `chapter_forecasts`/`forecast_settings`.
- [ ] **Step 3:** ciclo `migration:revert` → avvio (up) e controllo che il prezzo copiato ci sia di nuovo.
- [ ] **Step 4:** commit `feat(forecast): chapter forecast cache and per-type settings tables`.

### Task 3: Modulo backend `forecast` (caricamento, cache, API, ricalcolo)

**Files:**
- Create: `backend/src/apis/forecast/forecast.queries.ts`, `forecast.service.ts`, `forecast.controller.ts`, `forecast.module.ts`, `dto/forecast-setting.dto.ts`
- Create: `backend/src/apis/forecast/forecast.service.spec.ts`, `forecast.controller.spec.ts`, `forecast.int-spec.ts`
- Modify: `backend/src/app.module.ts` (registra `ForecastModule`)
- Modify: `backend/src/apis/spending-destinations/chapter-derivation.service.ts` (dopo il ricalcolo dei capitoli ricavati: `forecast.requestRefresh()` tramite `@Optional()`, come gli altri agganci)

**Interfaces:**
- Consumes: Task 1, Task 2; `CommitmentReconcileService.onReconciled`; `commitmentYears`, `COMMITMENT_SPENT` (`spending.queries.ts`); `buildChapterYear` (`chapter-year.ts`, da impegnare = assestato − impegnato); `utilitiesPaidOnOtherChapters` (`paid-elsewhere.sql.ts`).
- Produces (REST, `JwtAuthGuard` + `RolesGuard`, lettura tutti i ruoli):
  - `GET /forecast` → `{ computed_at, year, types: { hard_type: HardTypeEnum | 'MIXED'; current: { balance; status; totals }; next: { balance; status; extra; free } }[] }`
  - `GET /forecast/types/:hardType` → `{ computed_at, year, setting: { proposed_price; unit_price; increase_pct; trend }, current: { rows: { chapter_id; label; destination; utilities; billed; expected; committed; remaining; to_commit; non_supply_remaining; paid_elsewhere; coverage; balance; alert }[]; plan }, next: { rows: { chapter_id; label; prev_year_spend; expected; budget; budget_source: 'initial' | 'adjusted' | null; difference }[]; plan }, without_chapter: { utilities; billed; expected }, shares_without_lines: { chapter_id; amount }[] }`
  - `GET /forecast/chapters/:id` → utenze del capitolo `{ id; utility_code; hard_type; source; unit_price; years: FcUtilityYear[] }[]`, e riscrive la cache del capitolo
  - `PUT /forecast/settings/:hardType` (Admin, Operatore) body `{ unit_price: number | null; increase_pct: number | null }` → ricalcolo del tipo, risposta come `GET /forecast/types/:hardType`; tipo non in `HardTypeEnum` = 400
  - `POST /forecast/recalc` (Admin, Operatore) → `{ queued: true }`
  - `ForecastService.requestRefresh(): void` (coda: un giro alla volta, richieste durante un giro = un giro dopo)
  - cron `FORECAST_CRON` default `30 4 * * *` Europe/Rome, ricalcolo all'avvio

- [ ] **Step 1: test che falliscono.**
  - `forecast.service.spec.ts` (mock delle query): due richieste di `requestRefresh` durante un giro producono un solo giro successivo; un errore nel giro non blocca il successivo; `PUT` con tipo `INTERNET` e prezzo salva e ricalcola.
  - `forecast.controller.spec.ts`: `:hardType` non valido = 400; `PUT` richiede ruolo.
  - `forecast.int-spec.ts` (fixture di `src/test/integration/`): tipo luce con capitolo A (utenza con righe 2026 e impegno con rimanenza bassa) e capitolo B (impegno con rimanenza alta) → `GET /forecast/types/LIGHT` propone spostamento da B ad A con riduzione dell'impegno di B; cache riscritta dopo `onReconciled` (riga `chapter_forecasts` con `computed_at` nuovo).
- [ ] **Step 2:** `pnpm exec jest src/apis/forecast --maxWorkers=2` → FAIL; `docker exec -e MYSQL_DB=utenzepa_it utenzepa-api-1 pnpm run test:int -- forecast` → FAIL.
- [ ] **Step 3: implementare.**
  - queries: utenze non cancellate con capitolo o senza (tutte, per «senza capitolo»), tipo, presunto annuo; righe (`NOT_REJECTED_SQL`, `NOT_OFFSET_SQL`), rilevazioni, eventi (riusare le forme di `agreement-forecast.queries.ts`, caricate a blocchi di 200 utenze); impegni del capitolo per esercizio con rimanenza per impegno e flag `supply_linked` (collegato via `budget_commitment_contracts` a un contratto di fornitura che contiene un'utenza del capitolo); assestato, iniziale anno dopo; quote di fatture senza righe per capitolo; capitoli con `hard_type`, descrizione, destinazione.
  - service: prezzo del tipo = `proposedPrice` su tutte le utenze del tipo; prezzo per utenza = `proposedPrice([u])` ?? prezzo del tipo; `unit_price` a mano sostituisce entrambi; trend per tipo; `utilityYears` con `years = [anno − 1, anno, anno + 1]`; aggregazione per capitolo; sostituzione della cache in una transazione (DELETE + INSERT); impegnato/rimanenza/da impegnare letti al momento della risposta.
  - module: `onReconciled(() => requestRefresh())`, cron, avvio.
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5:** `pnpm run lint:ci` e `pnpm run type-check` nel container (filtrare `␍`); commit `feat(forecast): forecast API with per-chapter cache and recalc queue`.

### Task 4: Segnalazioni

**Files:**
- Modify: `backend/src/apis/anomalies/anomalies.queries.ts` (via `agreementsShort`, `chaptersVariationNeeded` dalla vecchia cache; nuove `chaptersCommitmentsShort`, `chaptersVariationNeeded` dalla cache nuova)
- Modify: `backend/src/apis/anomalies/anomalies.service.ts` e `anomalies.service.spec.ts` (mock posizionali in fondo, `toHaveBeenCalledTimes` del test «aggrega le 5 categorie»)
- Modify: `frontend/src/app/core/services/anomalies.service.ts`, `pages/budget-chapters/budget-chapters-filters.ts`, `pages/commitments/commitments-filters.ts`, dashboard (segnalazione nuova al posto di quella della convenzione)

**Interfaces:**
- Consumes: cache Task 2/3 e funzione pura `currentYearPlan` (Task 1).
- Produces: `chapters_commitments_short: AnomalyList<ChapterAnomaly & { missing: number; action: 'commit' | 'move' | 'variation' }>`; `chapters_variation_needed: AnomalyList<ChapterAnomaly & { missing: number; available: number }>` (stessa forma di oggi). `agreements_commitments_short` non esiste più.

Calcolo: la query legge cache dell'esercizio in corso + rimanenza/da impegnare per capitolo (letture già esistenti di `chapter-year`), il service applica `currentYearPlan` per tipo (Misti esclusi) con `alertOf`: capitoli con mancanza oltre soglia e copertura ≥ 60 % → `chapters_commitments_short`; capitoli a cui il piano assegna `variation > 0` → `chapters_variation_needed`.

- [ ] **Step 1:** test che falliscono in `anomalies.service.spec.ts`: due capitoli dello stesso tipo, uno che manca e uno che avanza → solo in `chapters_commitments_short` con `action: 'move'`, nessuna variazione; copertura 0,5 → in nessuna lista.
- [ ] **Step 2:** `pnpm exec jest src/apis/anomalies --maxWorkers=2` → FAIL.
- [ ] **Step 3:** implementare; frontend: chiavi e etichette («Impegni insufficienti» sugli elenchi Capitoli e Impegni).
- [ ] **Step 4:** stesso comando → PASS; `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng test --watch=false --include='**/anomalies*'"` → PASS.
- [ ] **Step 5:** commit `feat(anomalies): chapter commitments short from forecast cache`.

### Task 5: Pagina Fabbisogno (frontend)

**Files:**
- Create: `frontend/src/app/pages/forecast/forecast.model.ts` (gemelli delle risposte del Task 3), `forecast.service.ts` (estende `AbstractService`), `forecast-page.component.ts`, `forecast-type-tab.component.ts`, `forecast.helpers.ts` (+ `.spec.ts`: `simulateMoves` spostata da `agreement-forecast.helpers.ts`, `FORECAST_HINTS`, `forecastXlsx`)
- Modify: `frontend/src/app/app.routes.ts` (`{path: 'forecast', loadComponent: …}`), `frontend/src/app/comp/sidebar/sidebar.component.ts` (voce «Fabbisogno» dopo «Impegni», icona `query_stats`), `frontend/src/app/pages/guida/guida.ts` (`GUIDA_PER_PAGINA['forecast']`)

**Interfaces:**
- Consumes: API del Task 3.
- Produces: route `/forecast?type=LIGHT` (query param per il tab, usato dal collegamento del Task 6).

Contenuto (spec, «Interfaccia»): tab per tipo presenti in `GET /forecast` (Misti solo se c'è); in testa due riquadri (anno in corso / anno dopo) con esito e azioni; costo unitario proposto, campo a mano e «Torna al proposto», aumento % (Admin/Operatore, `PUT /forecast/settings`); tabelle anno in corso e anno dopo con tooltip sulle intestazioni (`.tip` + `matTooltip`); riquadro spostamenti con capitoli escludibili (ricalcolo locale con `simulateMoves`, non salvato); riga «Senza capitolo»; clic sul capitolo apre il dettaglio utenze (`GET /forecast/chapters/:id`), clic sull'utenza `EntityNavigatorService`; data del calcolo e **Ricalcola**; export `.xlsx` (un foglio per tipo, «Spostamenti», «Legenda»). Colori solo token `--app-*`/`--tone-*`. Componenti `ChangeDetectionStrategy.Eager`.

- [ ] **Step 1:** test che falliscono in `forecast.helpers.spec.ts`: `simulateMoves` con esclusione del donatore principale; `forecastXlsx` produce i fogli attesi con i totali del tipo uguali a `plan.balance`.
- [ ] **Step 2:** `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng test --watch=false --include='**/forecast*'"` → FAIL.
- [ ] **Step 3:** implementare.
- [ ] **Step 4:** stesso comando → PASS; `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng build --configuration production"` → OK, bundle iniziale sotto il budget; `pnpm run lint` senza errori.
- [ ] **Step 5:** commit `feat(forecast): forecast page by utility type`.

### Task 6: Togliere il fabbisogno della convenzione

**Files:**
- Delete: `backend/src/apis/agreement-forecast/` (intero), `backend/src/apis/spending/agreement-forecast.ts` e `.spec.ts` (le parti ancora usate sono già in `chapter-forecast.ts`)
- Modify: `backend/src/app.module.ts`
- Create: `backend/src/database/migrations/1797200000000-DropAgreementForecast.ts` (DROP `consip_agreement_forecasts` e `consip_agreement_prices`; `down` le ricrea vuote con le stesse FK/indici della `1796700000000-AgreementForecast`)
- Modify: `backend/src/database/schema-drift.baseline.txt` se cambia
- Delete: `frontend/src/app/pages/consip-agreement/agreement-forecast-tab.component.ts` (+ spec), `agreement-forecast.helpers.ts` (+ spec), `agreement-forecast.model.ts`
- Modify: `consip-agreement-sheet.component.html/.ts` (tab tolto; pulsante «Fabbisogno» in testata → `/forecast?type=<tipo prevalente>`, tipo calcolato dalle utenze degli ordini già caricate nel tab Contratti, senza utenze = nessun query param), `consip-agreement.service.ts` (via `forecast`), `consip-agreement-filters.ts` (via `CONSIP_AGREEMENT_SIGNALS` e `app-list-signals` se resta vuoto), `core/helpers/entity-status.ts` (via badge «Impegni insufficienti» della convenzione)

- [ ] **Step 1:** grep che nessun riferimento resti: `grep -rn "agreement-forecast\|AgreementForecast\|agreements_commitments_short\|AGREEMENT_FORECAST_CRON" backend/src frontend/src docker-compose*.yml .env.example` → solo migration storiche.
- [ ] **Step 2:** migration (scratch → `migrations/`), restart, riga in `migrations`, `schema:log` pulito, ciclo up → down → up.
- [ ] **Step 3:** `pnpm run type-check`, `pnpm run lint:ci` (backend); `ng build` e `pnpm run lint` (frontend) → OK; jest sui file toccati → PASS.
- [ ] **Step 4:** commit `refactor(consip-agreement): replace agreement forecast tab with link to forecast page`.

### Task 7: Guida, roadmap, documentazione, rilascio

**Files:**
- Modify: `frontend/public/guida/guida.md` (data in testa; sezione «Fabbisogno per tipo»: le due domande, esiti impegnare/spostare/variazione, riduzione di impegni, costo unitario e aumento, Misti e Senza capitolo, pagato altrove, limiti; «Gestire una convenzione CONSIP» senza tab; «Segnalazioni per elenco»; problema frequente «Il fabbisogno dice che mancano soldi» con Causa / Soluzione / Apri un ticket se)
- Modify: `docs/roadmap-patrimonio.md` (voce 24: rilascio b fatto in v1.63.0, cosa resta)
- Modify: `CLAUDE.md` (paragrafo «Fabbisogno della convenzione» → «Fabbisogno per tipo», cron `FORECAST_CRON`, cache `chapter_forecasts`, segnalazioni)
- Modify: `.env.example`, `docker-compose*.yml` se citano `AGREEMENT_FORECAST_CRON`
- Modify: `publiccode.yml` (`softwareVersion: v1.63.0`, `releaseDate`), Create: `docs/releases/v1.63.0.md` (Changelog, `### Sicurezza` non vuota, Aggiornamento con le due migration)

- [ ] **Step 1:** `docker exec utenzepa-frontend-1 sh -c "node scripts/check-guida.mjs"` → OK.
- [ ] **Step 2:** commit `docs: forecast by utility type guide and release notes v1.63.0`.

### Task 8: Verifica sul DB locale

- [ ] **Step 1:** con lo stack aggiornato, `GET /forecast` e `GET /forecast/types/LIGHT|GAS|WATER` con un utente temporaneo (procedura `docs/claude/testing-e2e.md`, eliminato subito dopo).
- [ ] **Step 2:** confronto del previsto 2026 luce e gas con la v1.56.0 sulle stesse utenze (prima del Task 6, o dal commit precedente): scarto per tipo nella PR.
- [ ] **Step 3:** acqua: calcolo «come al 31/12/2025» (parametro interno del service usato dal test, non esposto) contro il fatturato vero 2026: scarto nella PR.
- [ ] **Step 4:** E2E Playwright dall'host (viewport 1500×950, screenshot in `.playwright-mcp/`): tab Luce, clic su capitolo, prezzo a mano e «Torna al proposto», esclusione di un capitolo dagli spostamenti, export.
- [ ] **Step 5:** PR con i risultati; merge e tag solo con l'ok dell'utente.
