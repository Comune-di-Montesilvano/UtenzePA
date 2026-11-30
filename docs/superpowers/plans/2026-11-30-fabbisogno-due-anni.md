# Fabbisogno su due anni con canoni — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fabbisogno che conta anche i canoni dei capitoli, stima l'anno dopo senza andamento nascosto e mostra due schede leggibili (anno in corso, anno prossimo).

**Architecture:** Funzioni pure in `backend/src/apis/spending/` (consumi in `chapter-forecast.ts`, canoni nel nuovo `chapter-fee.ts`), composte da `ForecastService` che scrive la cache `chapter_forecasts` e risponde con una vista già pronta per anno. Frontend `pages/forecast/` riscritto in due schede con un pannello Parametri; il frontend non ricalcola tranne la simulazione delle esclusioni.

**Tech Stack:** NestJS 11 + TypeORM/MySQL 8, Jest; Angular 22 + Material, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-fabbisogno-due-anni-design.md`

## Global Constraints

- Release **v1.64.0** (minor, migration): `publiccode.yml` + `docs/releases/v1.64.0.md` con `### Sicurezza` non vuota.
- Niente HTTP 409: errori di validazione 400 con messaggio in italiano.
- SQL a mano solo in file `*.sql.ts` o migration; letture in `forecast.queries.ts` con QueryBuilder; `NOT_REJECTED_SQL` e `NOT_OFFSET_SQL` in ogni query che legge `invoices`.
- Migration scritta in scratch path e spostata a contenuto finale; verifica con `schema:log`; ciclo down → up.
- File CRLF: modifiche con Edit o Python `newline=''`, mai `sed -i`.
- Jest sempre `--maxWorkers=2`, solo i file rilevanti; comandi Docker uno alla volta.
- Frontend: token colore `light-dark()`, `ChangeDetectionStrategy.Eager`, `MatDialog` con `maxWidth`, date con `toIsoDate`, testi in italiano piano senza sigle.
- Guida operatori aggiornata nella stessa PR con data in testa; `check-guida` verde.
- Nessun dato personale (nomi, CF) in test, doc o commit: solo id e nomi fittizi.

## Review Focus

1. Capitolo con canone e utenze con presunto annuo: la stessa energia non deve contare due volte (consumi delle utenze senza righe proprie = 0).
2. Anno in corso: confronto «ancora da fatturare» contro «impegni rimasti + da impegnare»; il fatturato non va sottratto due volte.
3. Canone finito (nessuna fattura da 120 giorni, niente canone a mano): previsto e anno dopo 0.
4. Utenze senza capitolo: anno in corso solo previsto; cessate = 0.
5. Pagina e segnalazioni coincidono: `has_fee` in cache e stessa regola nelle riduzioni, anche nella simulazione delle esclusioni del frontend.
6. Aumento dell'anno dopo applicato una volta sola (dentro `utilityYears`, mai di nuovo in `view()`).
7. Canone finito: le utenze del capitolo tornano stimate dai consumi (`inFee` solo con canone attivo).
8. Migration idempotente dopo un avvio interrotto (DDL MySQL con commit implicito).

---

### Task 1: Anno dopo annualizzato e consumi «nel canone»

**Files:**
- Modify: `backend/src/apis/spending/chapter-forecast.ts` (`FcContext`, `costOf`, `utilityYears`, `ForecastSource`)
- Test: `backend/src/apis/spending/chapter-forecast.spec.ts`

**Interfaces:**
- Produces: `ForecastSource` += `'fee'`; `FcContext` += `nextIncreasePct: number` (aumento bollette del tipo, %), `inFee: boolean` (utenza di un capitolo con canone senza righe proprie negli ultimi 365 giorni); `FcUtilityYear` += `reliable: number` (importo di billed + expected da fonti affidabili).
- `utilityYears(u, ctx)` resta la firma; per `y === currentYear + 1` il valore è `expected` annualizzato (billed 0).

- [ ] **Step 1: Write the failing tests** in `describe('anno dopo')`:
  - `anno dopo = totale anno in corso / giorni contati × giorni a carico, senza andamento`: utenza con righe 01/01–31/10 a 1 €/giorno, senza consumi (origine `spend`, 1 €/giorno anche per nov–dic), `trend: 1.5` nel contesto → anno dopo = round2(365 × 1) (anno dopo non bisestile), non × 1,5. Secondo caso con storico: valore atteso calcolato dall'output dell'anno in corso (`(billed+expected)/days × giorni anno dopo`), non a mano.
  - `anno dopo × (1 + aumento bollette)`: `nextIncreasePct: 10` → × 1,10.
  - `attivata il 01/07 dell'anno in corso: annualizzata sull'anno dopo intero`.
  - `cessata quest'anno: anno dopo 0`.
  - `a bollette: billsYear × quota a carico × (1 + aumento)`.
  - `0 giorni contati: anno dopo 0`.
  - `nel canone (inFee): source 'fee', billed delle righe invariato, expected 0 in entrambi gli anni`.
  - `reliable`: storico/presunto contano billed + expected; `spend` e `bills` contano solo billed.
  - Rimuovere `good_days` da `FcUtilityYear` e riscrivere i test esistenti che lo asseriscono (sostituito da `reliable`).
  - Limite accettato (commento nel codice): righe senza periodo su un'utenza non «a bollette» aggiungono importo senza giorni e gonfiano un po' l'anno dopo.
- [ ] **Step 2: Run** `docker exec utenzepa-api-1 pnpm exec jest src/apis/spending/chapter-forecast.spec.ts --maxWorkers=2` — Expected: i nuovi test FAIL.
- [ ] **Step 3: Implement** in `utilityYears`: calcolare prima l'anno in corso; per l'anno dopo usare `chargeIntervals` per contare i giorni a carico e la formula sopra; `trend` resta solo nel ramo storico dell'anno in corso; `inFee` → `{source:'fee'}` con expected 0. Aggiornare i test esistenti che si aspettavano l'anno dopo con trend (ledger: Ruling).
- [ ] **Step 4: Run** lo stesso comando — Expected: PASS tutto il file.
- [ ] **Step 5: Commit** `feat(forecast): annualize next year without trend, fee-covered utilities`

### Task 2: Parte canoni e copertura sull'importo

**Files:**
- Create: `backend/src/apis/spending/chapter-fee.ts`, `backend/src/apis/spending/chapter-fee.spec.ts`
- Modify: `backend/src/apis/spending/chapter-forecast.ts` (`FcChapterYear`, `aggregate`, `withEmptyChapters`)

**Interfaces:**
- Produces:
  ```ts
  export interface FeeShare { amount: number; fiscal_year: number; invoice_date: string } // 'AAAA-MM-GG'
  export interface FeeSetting { fee_annual: number | null; fee_increase_pct: number | null }
  export interface ChapterFee {
    billed: number;      // quote dell'anno in corso
    annual: number;      // a mano o ultimi 365 giorni
    manual: boolean;
    ended: boolean;      // nessuna fattura da FEE_ENDED_DAYS e niente a mano
    expected: number;    // max(annual − billed, 0), 0 se ended
    next: number;        // annual × (1 + aumento), 0 se ended
    has_fee: boolean;    // annual > 0 || billed > 0
  }
  export const FEE_WINDOW_DAYS = 365;
  export const FEE_ENDED_DAYS = 120;
  export function chapterFee(shares: FeeShare[], setting: FeeSetting | undefined, today: number, year: number): ChapterFee;
  ```
  `FcChapterYear` += `fee_billed`, `fee_expected`, `has_fee`; `coverage` = reliable / (billed + expected), 1 se entrambi 0 e has_fee, 0 altrimenti.
  `aggregate(rows, fees: Map<number, ChapterFee>, year)` somma i canoni alle righe del capitolo (anno in corso: billed/expected; anno dopo: expected = next). `withEmptyChapters(rows, tabOfChapter, years, fees, year)` riceve anche `fees`: un capitolo con canone senza utenze ha le righe dal canone, non a zero.

- [ ] **Step 1: Write the failing tests** in `chapter-fee.spec.ts`: fatturato = quote con `fiscal_year` = anno; annuo = quote con `invoice_date` negli ultimi 365 giorni (una del 366° giorno esclusa); a mano vince e `manual: true`; ultima fattura 121 giorni fa senza a mano → `ended`, expected 0, next 0; a mano con fatture vecchie → non ended; aumento 35 → next = annual × 1,35; previsto mai negativo; nessuna quota e niente a mano → `has_fee: false`. In `chapter-forecast.spec.ts`: `aggregate con canone` (somma e `has_fee`), `copertura pesata sull'importo` (capitolo solo canone = 1).
- [ ] **Step 2: Run** `docker exec utenzepa-api-1 pnpm exec jest src/apis/spending/chapter-fee.spec.ts src/apis/spending/chapter-forecast.spec.ts --maxWorkers=2` — Expected: FAIL (modulo mancante, asserzioni aggregate).
- [ ] **Step 3: Implement** `chapterFee` e le modifiche ad `aggregate`/`withEmptyChapters` (capitoli vuoti con canone prendono la riga del canone).
- [ ] **Step 4: Run** lo stesso comando — Expected: PASS.
- [ ] **Step 5: Commit** `feat(forecast): chapter fee part and amount-weighted coverage`

### Task 3: Piani con capitoli a canone e utenze senza capitolo

**Files:**
- Modify: `backend/src/apis/spending/chapter-forecast.ts` (`FcBalanceInput`, `currentYearPlan`, `nextYearPlan`)
- Modify: `backend/src/apis/anomalies/anomalies.service.ts` (`forecastAnomalies`, legge `has_fee` dalle righe; nella spec righe finte). La query `chapterForecastRows` cambia nel Task 4, con la colonna.
- Test: `chapter-forecast.spec.ts`, `backend/src/apis/anomalies/anomalies.service.spec.ts`

**Interfaces:**
- Consumes: `has_fee` da Task 2.
- Produces: `FcBalanceInput` += `has_fee: boolean`; `currentYearPlan(rows, unassigned = 0)` → `FcCurrentPlan` += `totals.assign` (= `unassigned`, previsto delle utenze senza capitolo, fuori da variazione e saldo dei capitoli); azione per un donatore con `has_fee`: solo `free`, mai `excess`/`reduce`.

- [ ] **Step 1: Write the failing tests**: `capitolo con canone che avanza: cede il non impegnato, mai riduce i suoi impegni`; `utenze senza capitolo: totals.assign, nessuna variazione in più`; in anomalies spec `forecastAnomalies non riduce l'eccesso di un capitolo con canone` (aggiornare i `toHaveBeenCalledTimes` se cambia il numero di query).
- [ ] **Step 2: Run** `docker exec utenzepa-api-1 pnpm exec jest src/apis/spending/chapter-forecast.spec.ts src/apis/anomalies/anomalies.service.spec.ts --maxWorkers=2` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** lo stesso comando — Expected: PASS.
- [ ] **Step 5: Commit** `fix(forecast): never cut fee chapters' commitments, track unassigned utilities`

### Task 4: Migration, impostazioni per capitolo, letture e calcolo nel service

**Files:**
- Create: `backend/src/database/migrations/1797300000000-ForecastChapterFees.ts`, `backend/src/apis/forecast/entity/forecast-chapter-setting.entity.ts`, `backend/src/apis/forecast/dto/forecast-chapter-setting.dto.ts`
- Modify: `backend/src/apis/forecast/entity/chapter-forecast.entity.ts`, `forecast.module.ts`, `forecast.queries.ts`, `forecast.service.ts` (`compute`, `writeCache`, `setChapterSetting`), `forecast.controller.ts`, `backend/src/apis/anomalies/anomalies.queries.ts` (`chapterForecastRows` seleziona `f.has_fee`)
- Test: `backend/src/apis/forecast/forecast.int-spec.ts`, `forecast.controller.spec.ts`

**Interfaces:**
- Consumes: `chapterFee`, `aggregate(rows, fees, year)`, `FcContext.nextIncreasePct/inFee`.
- Produces:
  - Tabella `forecast_chapter_settings` (id, `budget_chapter_id_fk` unique FK cascade, `fee_annual` decimal(14,2) null, `fee_increase_pct` decimal(6,2) null, `updated_by_user_id` int null, `update_date` timestamp(6)); `chapter_forecasts` += `fee_billed`/`fee_expected` decimal(14,2) NOT NULL DEFAULT 0, `has_fee` tinyint NOT NULL DEFAULT 0.
  - Query `feeShares(m, since)` → righe `{chapter_id, amount, fiscal_year, invoice_date}` di quote su impegni non cancellati di fatture senza righe su utenze, con `NOT_REJECTED_SQL` **e** `NOT_OFFSET_SQL` (`sharesWithoutLines` non ha il secondo: non copiarla), da `since` = 1/1 dell'anno in corso o 365 giorni fa, il minore; `chapterContractTypes(m)` → `{chapter_id, hard_type}` dai contratti degli impegni, usata **solo** per i capitoli con `has_fee` senza tab (altrimenti ogni capitolo con impegni entrerebbe nei tab come donatore vuoto).
  - Ordine in `compute`: prima `fees` (per capitolo), poi `utilityYears` con `inFee = fee.has_fee && !fee.ended && nessuna riga propria negli ultimi 365 giorni` (canone finito = l'energia torna nei consumi).
  - `PUT /forecast/chapters/:id/settings` body `{fee_annual: number|null, fee_increase_pct: number|null}` (Admin/Operatore) → `TypeView` del tab del capitolo; 400: capitolo inesistente/cancellato, `fee_annual < 0`, aumento fuori [−100, 1000].
  - `compute`: `fees: Map<chapterId, ChapterFee>`; `tabOfChapter` anche per capitoli con canone senza utenze (tipo dai contratti, più tipi = MIXED); `inFee` per le utenze del capitolo con canone senza righe negli ultimi 365 giorni; `nextIncreasePct` = `increase_pct` del tipo.

- [ ] **Step 1: Write the failing int-spec tests**: capitolo con sole fatture senza righe → riga cache con `fee_billed`, `fee_expected`, `has_fee = 1`; canone finito (ultima fattura 200 giorni fa) → utenze del capitolo stimate dai consumi, non 0; fattura compensata esclusa dal canone; capitolo con canone senza utenze e impegno legato a contratto con utenze luce → tab LIGHT; `PUT` salva e ricalcola (annuo a mano usato), riga senza valori eliminata, 400 sui tre casi. Controller spec: route e ruoli.
- [ ] **Step 2: Run** `docker exec -e MYSQL_DB=utenzepa_it utenzepa-api-1 pnpm run test:int forecast` e `docker exec utenzepa-api-1 pnpm exec jest src/apis/forecast/forecast.controller.spec.ts --maxWorkers=2` — Expected: FAIL.
- [ ] **Step 3: Implement** migration: DDL da `migration:generate` (solo gli statement della feature), resa idempotente come la v1.63.1 — `DROP TABLE IF EXISTS forecast_chapter_settings` prima del CREATE; `chapter_forecasts` è cache: `DROP TABLE IF EXISTS` + CREATE con le colonne nuove (e FK) invece di ADD COLUMN; `has_fee` = `tinyint NOT NULL DEFAULT 0` in migration ed entity `@Column({ type: 'tinyint', default: 0 })`; down ricrea la tabella com'era. Scratch → `src/database/migrations/`, verificare la riga in `migrations`, `schema:log` pulito sulle tabelle toccate, `schema-drift.baseline.txt` invariato, down → up. Poi entity, DTO, query, service (rimuovere il `factor` dell'aumento da `view()`: lo applica già `utilityYears`), controller.
- [ ] **Step 4: Run** gli stessi comandi — Expected: PASS.
- [ ] **Step 5: Commit** `feat(forecast): chapter fee settings and fee-aware computation`

### Task 5: Vista per anno (API)

**Files:**
- Modify: `backend/src/apis/forecast/forecast.service.ts` (`TypeView`, `view`, `summary`, `mergePlans`, `mergeNext`), `forecast.service.spec.ts`

**Interfaces:**
- Produces (`TypeView`):
  ```ts
  setting: { proposed_price; unit_price; increase_pct; trend }
  current: {
    headline: { status: 'ok'|'short'; to_bill: number; available: number; balance: number };
    actions: CurrentStep[];   // ordine: commit, move (con reduce), variation, assign_chapter
    rows: CurrentRow[];       // billed, to_bill, total, remaining, to_commit, difference, outcome, fee: ChapterFeeView, alert, chips (paid_elsewhere, non_supply_remaining)
    commitments: {id; label; chapter_id}[];
    without_chapter: { utilities; billed; to_bill };
  }
  next: {
    headline: { need; budget; short; surplus; moves; extra; status };
    actions: NextStep[];      // move, extra
    rows: NextRow[];          // current_total, usage_increase_pct, fee_increase_pct|null, need, budget, budget_source, difference, has_fee
    without_chapter: { utilities; need };
  }
  type CurrentStep = { kind: 'commit'|'move'|'variation'|'assign_chapter'; chapter_id: number|null; from_chapter_id?: number; reduce?: {commitment_id; amount}[]; amount: number };
  type NextStep = { kind: 'move'|'extra'; chapter_id: number|null; from_chapter_id?: number; amount: number };
  ChapterFeeView = { billed; expected; annual; manual; ended; increase_pct } | null
  ```
  `summary()` ritorna per tipo `current.headline` e `next.headline`.
  - Anno dopo: `view()` legge la riga year+1 della cache così com'è (aumento consumi già dentro da `utilityYears`, canone da `fee.next`); nessun `factor` né in `nextRows` né in `without_chapter`.
  - Anno in corso, utenze senza capitolo: `headline.to_bill` le **include** (entrano nei totali, spec obiettivo 4), `available` no; quindi `balance` le sconta, ma la variazione no: la loro parte va nello step `assign_chapter`. `status` = 'short' se variazione > 0 o `assign_chapter` > 0.

- [ ] **Step 1: Write the failing test** in `forecast.service.spec.ts` (calcolo finto, come i test esistenti): headline anno in corso = rimanenze + da impegnare − ancora da fatturare (utenze senza capitolo comprese); `actions` nell'ordine; riga senza capitolo nell'anno dopo dentro `extra`; aumento bollette 10 % applicato una volta sola al «serve» dell'anno dopo.
- [ ] **Step 2: Run** `docker exec utenzepa-api-1 pnpm exec jest src/apis/forecast --maxWorkers=2` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** lo stesso comando + `docker exec utenzepa-api-1 pnpm run type-check` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(forecast): per-year view with headline and steps`

### Task 6: Pagina in due schede

**Files:**
- Modify: `frontend/src/app/pages/forecast/forecast.model.ts`, `forecast.helpers.ts`, `forecast.helpers.spec.ts`, `forecast.service.ts`, `forecast-page.component.ts`, `forecast-type-tab.component.ts`
- Create: `frontend/src/app/pages/forecast/forecast-year-current.component.ts`, `forecast-year-next.component.ts`, `forecast-settings-dialog.component.ts`

**Interfaces:**
- Consumes: `TypeView` di Task 5; `PUT /forecast/settings/:hardType`, `PUT /forecast/chapters/:id/settings`.
- Produces helpers: `currentSentence(v): string`, `nextSentence(v): string` (entrambe con «costo a mano X €/kWh, dalle bollette Y» quando c'è un costo a mano), `stepText(v, step): string`, `currentMoveRows`/`nextMoveRows`/`simulateMoves` sulle righe (con `has_fee`: nell'anno in corso un capitolo con canone offre al massimo `max(to_commit,0) − max(to_bill − remaining,0)`, mai l'eccesso di impegni), `SOURCE_LABEL` con `fee: 'Nel canone'`, `forecastXlsx(views)` con fogli «Luce 2026», «Luce 2027», «Cosa fare», «Legenda».

- [ ] **Step 1: Write the failing Vitest tests** in `forecast.helpers.spec.ts` (riscrivere le fixture esistenti con `shares_without_lines`/`prev_year_spend` sulla forma nuova): frasi (es. «Mancano 143.000 € su 1 capitolo», costo a mano nella frase), `stepText` per ogni `kind` (italiano piano, importi senza decimali), `simulateMoves` con esclusioni non taglia l'impegno di un capitolo con canone, fogli dell'export.
- [ ] **Step 2: Run** `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng test --watch=false --include=src/app/pages/forecast/forecast.helpers.spec.ts"` — Expected: FAIL.
- [ ] **Step 3: Implement** helpers e componenti secondo la sezione Interfaccia della spec (schede `mat-tab-group` con `aria-label`, frase, «Cosa fare» numerato, tabella, dettaglio capitolo con canone e utenze, pannello Parametri con costo a mano/proposto/«Torna al proposto»/aumento bollette e, per i capitoli con canone, canone annuo a mano e aumento; aumento canone modificabile anche in riga nella scheda anno prossimo; avviso copertura < 60 % come icona con tooltip).
- [ ] **Step 4: Run** il test sopra, `docker exec utenzepa-frontend-1 sh -c "pnpm run lint"` e `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng build --configuration production"` — Expected: PASS, budget bundle rispettato.
- [ ] **Step 5: Commit** `feat(forecast): two-year page with steps and settings panel`

### Task 7: Guida, documentazione, release e verifica reale

**Files:**
- Modify: `frontend/public/guida/guida.md`, `CLAUDE.md` (voce Fabbisogno), `publiccode.yml`, `docs/roadmap-patrimonio.md` (voce 24 se serve)
- Create: `docs/releases/v1.64.0.md`

- [ ] **Step 1:** Riscrivere il **corpo** (titoli invariati: sono citati a guida.md e in `GUIDA_PER_PAGINA`, rinominarli rompe `check-guida`) di «Controllare il fabbisogno per tipo di utenza» e «Il fabbisogno dice che mancano soldi» (canoni, due schede, Parametri, «Torna al proposto» per il costo copiato dalla convenzione), data in testa. Run `docker exec utenzepa-frontend-1 sh -c "node scripts/check-guida.mjs"` — Expected: ok.
- [ ] **Step 2:** Note v1.64.0 (Novità, Correzioni: canone letto come vuoto, anno dopo gonfiato; Sicurezza: nessuna; Aggiornamento: migration `ForecastChapterFees`, consiglio di togliere il costo a mano copiato), bump `publiccode.yml`.
- [ ] **Step 3:** Verifica sul DB locale (utente temporaneo id 90001, eliminato dopo): luce 13504/0 con previsto 2026 ≈ annuo − 576 mila €, aumento canone 35 % → 2027 ≈ annuo × 1,35; nessuna riduzione di 2024/566/1; 2027 dei capitoli consumi vicino al 2026; E2E Playwright su due schede, Parametri, dettaglio, export. Riportare i numeri nella PR.
- [ ] **Step 4: Commit** `docs(forecast): guide, release notes v1.64.0`
