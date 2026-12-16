# Avvisi lavori programmati e-distribuzione — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Leggere da una casella dedicata le mail di e-distribuzione, copiarle aggiungendo sotto ogni POD cosa alimenta, e inoltrarle in Ccn a un elenco di indirizzi.

**Architecture:** Modulo NestJS `apis/outage-notices/` sul modello dell'import PEC: client IMAP in sola lettura riusato (`ImapPecMailbox` con config da prefisso env), cron ogni 15 minuti, registro `outage_notices` per idempotenza e ritentativi, stato singolo e destinatari nel DB. Funzioni pure per parsing, arricchimento e filtri; query in `*.queries.ts`; invio con `EMailerService` esteso con `bcc`. Frontend: pagina Admin `/outage-notices` e pannello anomalie.

**Tech Stack:** NestJS 11, TypeORM/MySQL 8, imapflow, mailparser, nodemailer, Angular 22 + Material.

**Spec:** `docs/superpowers/specs/2026-12-16-avvisi-lavori-edistribuzione-design.md`

## Global Constraints

- Casella in sola lettura: `mailboxOpen('INBOX', { readOnly: true })`, mai flag/spostamenti/cancellazioni.
- Variabili: `OUTAGE_IMAP_HOST`, `OUTAGE_IMAP_PORT` (993), `OUTAGE_IMAP_TLS` (true), `OUTAGE_IMAP_USER`, `OUTAGE_IMAP_PASSWORD`, `OUTAGE_NOTICE_CRON` (`*/15 * * * *`, Europe/Rome), `OUTAGE_NOTICES_DISABLED` (`true` in dev), `APP_PUBLIC_URL` (facoltativa). In `docker-compose.yml` sempre `${VAR:-}`.
- Mittente accettato: dominio `e-distribuzione.com` o suoi sottodomini, qualunque oggetto.
- Oggetto inoltrato: `[UtenzePA] ` + oggetto originale. Riga in testa: «Avviso di e-distribuzione ricevuto il <gg/mm/aaaa hh:mm>. Sotto ogni fornitura UtenzePA indica cosa alimenta.»
- POD non in anagrafica: «Fornitura non presente in UtenzePA».
- Destinatari sempre in Ccn (`bcc`); `to` = la casella SMTP di UtenzePA (`USERNAME_EMAIL`).
- Doppione = stesso `message_id`, o stesso hash del testo normalizzato già `SENT` negli ultimi 30 giorni → `DUPLICATE`.
- `SKIPPED_OLD` = tutte le date `gg/mm/aaaa` del testo prima di oggi (giorno di Roma); senza date si inoltra.
- `SEND_FAILED` ritentato a ogni giro per 24 ore dalla ricezione.
- SQL a mano solo in `*.sql.ts`; letture in `outage-notices.queries.ts`. Niente HTTP 409 (400). Sorgenti CRLF: Edit o Python con `newline=''`.
- Nessun dato reale nel repo: fixture con POD e indirizzi fittizi.
- Guida aggiornata con la data in testa; release v1.74.0 (migration = minor).

## Review Focus

1. Mail inoltrata a mano da Outlook (il mittente esterno è la persona, l'originale è un allegato `message/rfc822` o testo citato): deve essere accettata e copiata dall'originale annidato → test in Task 1.
2. Stesso POD citato due volte nella mail (due giorni di lavori): blocco aggiunto sotto ogni occorrenza, una sola query → test in Task 1 e Task 3.
3. Casella con UIDVALIDITY cambiata (casella ricreata): si rilegge tutto ma niente reinvii (dedupe su `message_id`/hash, date passate saltate) → test in Task 5.
4. Elenco destinatari vuoto con funzione accesa: niente invio, stato `SEND_FAILED` con errore «Nessun destinatario» (si vede in dashboard), nessun crash → test in Task 5.
5. POD scritto a 15 caratteri o in minuscolo nella mail: trovato e abbinato all'utenza a 14 → test in Task 1.

---

### Task 1: Parsing e arricchimento (funzioni pure)

**Files:**
- Create: `backend/src/apis/outage-notices/notice-mail.ts`
- Create: `backend/src/apis/outage-notices/notice-enrich.ts`
- Create: `backend/src/apis/outage-notices/fixtures/lavori-programmati.eml` (copia della mail del 14/12/2026 senza intestazioni `Received`/`ARC`/`DKIM`/`Delivered-To`, POD `IT001E00000001`, `IT001E00000002`, `IT001E00000003`, indirizzi `V ROMA 1`, `V MILANO SN`, `V TORINO 33`, comune `CITTÀ`, destinatario `avvisi@example.it`)
- Test: `backend/src/apis/outage-notices/notice-mail.spec.ts`, `notice-enrich.spec.ts`

**Interfaces:**
- Produces:
  - `interface ParsedNotice { messageId: string; date: Date | null; from: string; subject: string; text: string; html: string | null }`
  - `parseNotice(raw: Buffer): Promise<ParsedNotice | null>` — null se non è di e-distribuzione; se c'è un `message/rfc822` di e-distribuzione dentro, restituisce quello (con `messageId` dell'esterno).
  - `isEdistribuzioneSender(address: string): boolean`
  - `findPods(text: string): string[]` — distinti, normalizzati, in ordine di apparizione; regex `IT\d{3}E[0-9A-Z]{8,9}` case-insensitive, normalizzati con `normalizeUtilityCode` di `invoice-import/pattern/utility-code.ts`.
  - `allDatesPast(text: string, today: string /* AAAA-MM-GG */): boolean` — false se nessuna data.
  - `contentHash(text: string): string` — sha1 del testo con spazi compressi e trim.
  - `interface SupplyInfo { utilityId: number; status: string; customerCode: string | null; assets: { name: string; fn: string | null; address: string | null; destination: string | null }[]; plants: { name: string; type: string | null; address: string | null; destination: string | null; assets: string[] }[] }`
  - `enrichText(text: string, info: Map<string, SupplyInfo>, link: (id: number) => string | null): string`
  - `enrichHtml(html: string, info: Map<string, SupplyInfo>, link: (id: number) => string | null): string`
  - `forwardSubject(subject: string): string`, `forwardHeader(received: Date | null): { text: string; html: string }`

- [ ] **Step 1: Write failing tests** — in `notice-mail.spec.ts`:
  - `fixture: parsed, 3 POD in order` → `findPods(n.text)` = `['IT001E00000001','IT001E00000002','IT001E00000003']`, `n.subject` = `'LAVORI PROGRAMMATI'`.
  - `sender: subdomain ok, lookalike no` → `isEdistribuzioneSender('no_reply@notifiche.e-distribuzione.com')` true, `'x@e-distribuzione.com'` true, `'x@e-distribuzione.com.evil.it'` false, `'x@fake-e-distribuzione.com'` false.
  - `other sender → null` (mail costruita con `From: a@example.it`, senza allegati).
  - `forwarded as attachment → inner message` (mail esterna `From: persona@example.it` con il fixture come `message/rfc822`) → `from` contiene `e-distribuzione.com`, 3 POD.
  - `POD 15 chars and lowercase` → `findPods('it001e000000011 e IT001E00000002')` = `['IT001E00000001','IT001E00000002']` (normalizzazione 15→14 come `normalizeUtilityCode`).
  - `allDatesPast` → `('il 18/12/2026', '2026-12-17')` false, `('il 18/12/2026 e 10/12/2026','2026-12-19')` true, `('nessuna data','2026-12-19')` false.
  - `contentHash` uguale per testi che differiscono solo per spazi/a capo.
  In `notice-enrich.spec.ts`:
  - `text: block under each POD line, unknown POD noted, rest unchanged` → righe dei POD seguite da righe rientrate con nome impianto/immobile; POD assente dalla mappa → «Fornitura non presente in UtenzePA»; le righe non POD identiche all'originale.
  - `html: block after the <li> holding the POD, twice if cited twice`.
  - `link only when provided` (`link = () => null` → nessun `http`).
  - `forwardSubject('LAVORI PROGRAMMATI')` = `'[UtenzePA] LAVORI PROGRAMMATI'`; non raddoppia il prefisso.
- [ ] **Step 2:** `docker exec utenzepa-api-1 sh -c 'cd /usr/src/app && pnpm exec jest src/apis/outage-notices --maxWorkers=2'` → FAIL (moduli assenti).
- [ ] **Step 3: Implement** in `notice-mail.ts` con `simpleParser` (testo: `parsed.text`; il `text/plain` di e-distribuzione contiene `<li>`: sostituire `</li>` e `<li>` con a capo e togliere i tag prima di cercare). `notice-enrich.ts`: testo = per riga, se contiene un POD aggiunge sotto righe `    → ` per ogni immobile/impianto; HTML = escape dei valori, blocco `<div style="margin:2px 0 8px 16px;color:#444;font-size:13px">` inserito dopo il `</li>` (o dopo la riga di testo se il POD non è in un `<li>`). Una riga di blocco per immobile («Immobile: nome · funzione · indirizzo · destinazione») e per impianto («Impianto: nome (tipo) · indirizzo · destinazione · immobili: …»), poi stato utenza e link.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5: Commit** `feat(outage-notices): parse and enrich e-distribuzione notices`.

### Task 2: Entity, migration, stato e destinatari

**Files:**
- Create: `backend/src/apis/outage-notices/entity/outage-notice.entity.ts`, `outage-notice-state.entity.ts`, `outage-notice-recipient.entity.ts`, `enum/outage-notice-status.enum.ts`
- Create: `backend/src/database/migrations/1798100000000-OutageNotices.ts` (prima in scratch path, poi spostata)

**Interfaces:**
- Produces:
  - `enum OutageNoticeStatus { SENT, IGNORED, SEND_FAILED, SKIPPED_OLD, DUPLICATE }` (valori stringa uguali ai nomi).
  - `outage_notices`: `id`, `message_id varchar(500) UNIQUE`, `uid_validity bigint`, `uid bigint`, `sender varchar(320)`, `subject varchar(500)`, `received_at datetime NULL`, `status varchar(20)`, `content_hash char(40) NULL` (indice), `pods json NULL` (`[{pod, utility_id|null}]`), `sent_at datetime NULL`, `recipients_count int NULL`, `error varchar(500) NULL`, `create_date`, `update_date`.
  - `outage_notice_state` (riga id=1): `enabled boolean default false`, `uid_validity bigint NULL`, `last_uid bigint NULL`, `last_run_at`, `last_success_at`, `last_error varchar(500) NULL`.
  - `outage_notice_recipients`: `id`, `email varchar(320) UNIQUE`, `create_date`.

- [ ] **Step 1:** scrivi entity e migration (up crea le 3 tabelle + `INSERT INTO outage_notice_state (id, enabled) VALUES (1, 0)`; down le elimina).
- [ ] **Step 2:** sposta la migration, `rm -rf dist tsconfig.build.tsbuildinfo`, `docker restart utenzepa-api-1`; verifica `SELECT name FROM migrations ORDER BY id DESC LIMIT 1` = `OutageNotices1798100000000`.
- [ ] **Step 3:** `pnpm run schema:log` nel container → nessuno statement sulle 3 tabelle.
- [ ] **Step 4:** ciclo `migration:revert` → `migration:run` ok.
- [ ] **Step 5: Commit** `feat(outage-notices): notices registry, state and recipients tables`.

### Task 3: Query dei dati di fornitura

**Files:**
- Create: `backend/src/apis/outage-notices/outage-notices.queries.ts`
- Test: `backend/src/apis/outage-notices/outage-notices.int-spec.ts`

**Interfaces:**
- Consumes: `SupplyInfo` (Task 1).
- Produces: `supplyInfo(m: EntityManager, pods: string[]): Promise<Map<string, SupplyInfo>>` (pods vuoto → mappa vuota, senza query); `recentSentHash(m, hash: string, since: Date): Promise<boolean>`.

- [ ] **Step 1: Write failing int tests:**
  - `utenza con immobile e impianto (con il suo immobile), destinazioni e funzione` → mappa con chiave POD, `assets[0].name`, `plants[0].type`, `plants[0].assets` = nome dell'immobile dell'impianto, `destination` = nome della destinazione.
  - `utenza cancellata ignorata, POD assente fuori dalla mappa`.
  - `stato` = etichetta di `cost_status` (es. `'COMUNE'` → «A carico del Comune», da `costInfo`/etichette esistenti in `apis/utility/cost-status.ts`) e «Cessata» se `supply_active = 0`.
  - `recentSentHash` true solo per `SENT` con `sent_at` ≥ since.
- [ ] **Step 2:** `MSYS_NO_PATHCONV=1 docker exec -e MYSQL_DB=utenzepa_it utenzepa-api-1 sh -c 'cd /usr/src/app && pnpm run test:int src/apis/outage-notices'` → FAIL.
- [ ] **Step 3: Implement** con QueryBuilder: utenze per `utility_id IN (:...pods)` e `deleted = 0`; join `utility_assets`/`assets`/`asset_functions`/`spending_destinations`, `utility_plants`/`plants`/`plant_assets`; tre query (utenze, immobili, impianti) ricomposte in TS. Tipo impianto con l'etichetta usata dal frontend se esiste lato backend, altrimenti il valore salvato.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5: Commit** `feat(outage-notices): supply info by POD`.

### Task 4: Ccn nell'invio email

**Files:**
- Modify: `backend/src/core/email/email.service.ts`
- Test: `backend/src/core/email/email.service.spec.ts` (nuovo)

**Interfaces:**
- Produces: `sendMail(to: string, subject: string, text: string, html?: string, fromName = 'UtenzePA', bcc?: string[]): Promise<boolean>`; `get senderAddress(): string | undefined` (= `USERNAME_EMAIL`).

- [ ] **Step 1:** test con `nodemailer.createTransport` mockato: `bcc` passato al transporter come array; senza `bcc` la chiamata resta quella di oggi (auth e setup invariati).
- [ ] **Step 2:** `pnpm exec jest src/core/email --maxWorkers=2` → FAIL.
- [ ] **Step 3:** aggiungi il parametro e il getter.
- [ ] **Step 4:** stesso comando + `pnpm exec jest src/apis/auth src/apis/setup --maxWorkers=2` → PASS.
- [ ] **Step 5: Commit** `feat(email): bcc recipients`.

### Task 5: Service, modulo, cron e API

**Files:**
- Modify: `backend/src/apis/invoice-import/pec-imap.client.ts` (`imapConfigFromEnv(env, prefix = 'PEC_IMAP')`)
- Create: `backend/src/apis/outage-notices/outage-notices.service.ts`, `outage-notices.module.ts`, `outage-notices.controller.ts`, `dto/update-outage-notices.dto.ts`, `dto/add-recipient.dto.ts`
- Modify: `backend/src/app.module.ts`, `docker-compose.yml`, `.env.example`, `docker-compose.override.yml` (`OUTAGE_NOTICES_DISABLED=true`)
- Test: `backend/src/apis/outage-notices/outage-notices.service.spec.ts`, `backend/src/apis/invoice-import/pec-imap.client.spec.ts` (prefisso)

**Interfaces:**
- Consumes: Task 1–4; `PecMailbox`/`ImapPecMailbox` (riusati come sono).
- Produces:
  - token `OUTAGE_MAILBOX_FACTORY` (`() => PecMailbox`), cron `outage-notices` registrato in `onModuleInit` come in `invoice-import.module.ts`.
  - `OutageNoticesService`: `configured: boolean`, `isRunning: boolean`, `runOnce(): Promise<void>`, `getStatus(): Promise<OutageNoticesStatus>`, `setEnabled(on: boolean)`, `recipients(): Promise<{id: number; email: string}[]>`, `addRecipient(email: string)` (doppione = 400), `removeRecipient(id: number)`, `sendTest(): Promise<void>` (ultimo avviso del registro, oggetto con `[PROVA] ` davanti a `[UtenzePA] `; nessun avviso = 400).
  - `OutageNoticesStatus { configured; forcedOff; enabled; running; lastRunAt; lastSuccessAt; lastError; recipients: number; notices: {id; received_at; subject; status; pods_count; recipients_count; error}[] /* ultimi 20 */ }`.
  - Rotte Admin (`JwtAuthGuard`, `RolesGuard`, `@Roles('Admin')`) su `outage-notices`: `GET status`, `PATCH` `{enabled}`, `POST run` (stessi 400 dell'import fatture), `GET recipients`, `POST recipients` `{email}` (`@IsEmail`), `DELETE recipients/:id`, `POST test`.
- Logica di `runOnce`, in ordine: esce se non configurato, spento o forzato off; apre la casella; se `uid_validity` diverso riparte da UID 0; per ogni messaggio oltre `last_uid`: `message_id` già nel registro → salta; `parseNotice` null → `IGNORED`; `allDatesPast` → `SKIPPED_OLD`; `recentSentHash` (30 giorni) → `DUPLICATE`; altrimenti invio; aggiorna `last_uid` dopo ogni messaggio. Poi ritenta i `SEND_FAILED` con `received_at` nelle ultime 24 ore rileggendoli con `fetchRaw`. Errore di casella → `last_error`, nessun crash. Nessun destinatario → `SEND_FAILED` «Nessun destinatario».

- [ ] **Step 1: Write failing tests** (mailbox finta da array di `{uid, raw}`, `EMailerService` mockato, repository TypeORM mockati come negli spec dell'import fatture):
  - `avviso valido: inviato in Ccn a tutti, oggetto [UtenzePA], registro SENT con pods e recipients_count`.
  - `mittente diverso: IGNORED, nessun invio`.
  - `date tutte passate: SKIPPED_OLD`.
  - `stesso testo già inviato: DUPLICATE`; `stesso message_id: nessun nuovo record`.
  - `UIDVALIDITY cambiata: rilegge da 0, nessun reinvio dei message_id noti`.
  - `nessun destinatario: SEND_FAILED «Nessun destinatario»`.
  - `invio fallito poi riuscito al giro dopo (entro 24 ore): SENT`; `oltre 24 ore: resta SEND_FAILED, nessun tentativo`.
  - `spento o OUTAGE_NOTICES_DISABLED=true: casella non aperta`.
  - `imapConfigFromEnv(env, 'OUTAGE_IMAP')` legge le variabili col prefisso; default invariato per la PEC.
- [ ] **Step 2:** `pnpm exec jest src/apis/outage-notices src/apis/invoice-import/pec-imap.client.spec.ts --maxWorkers=2` → FAIL.
- [ ] **Step 3: Implement** service, modulo (registrato in `app.module.ts`, `TypeOrmModule.forFeature` con le 3 entity), controller, DTO; variabili in compose/`.env.example`; link scheda = `${APP_PUBLIC_URL}/utilities?selectedId=${id}` se la variabile c'è.
- [ ] **Step 4:** stesso comando + `pnpm run type-check` → PASS.
- [ ] **Step 5: Verifica manuale locale** (solo invio: la lettura IMAP la coprono gli spec): uno script in `backend/.cache/` che passa il fixture a `parseNotice` + `enrichText/Html` con `supplyInfo` sul DB locale e lo manda con `EMailerService` a mailpit (`http://localhost:8026`). Atteso: mail in Ccn, oggetto `[UtenzePA] LAVORI PROGRAMMATI`, blocchi sotto i POD.
- [ ] **Step 6: Commit** `feat(outage-notices): read, enrich and forward e-distribuzione notices`.

### Task 6: Anomalie

**Files:**
- Modify: `backend/src/apis/anomalies/anomalies.queries.ts`, `anomalies.service.ts`, `anomalies.service.spec.ts`, `anomalies.int-spec.ts` (`toHaveLength(56)` → `58`)
- Modify: `frontend/src/app/core/services/anomalies.service.ts`, `frontend/src/app/pages/dashboard/anomalies-card.component.ts` (gruppo `invoices` → nuovo gruppo o in coda a quello dell'import; voce cliccabile verso `/outage-notices`)

**Interfaces:**
- Produces: `outage_notices_failed: AnomalyList<{id: number; subject: string; received_at: string; error: string | null}>` (stato `SEND_FAILED`, ultimi 30 giorni); `outage_notices_stale: AnomalyList<{last_success_at: string | null}>` (acceso, configurato, non forzato off, `last_success_at` nullo o più vecchio di 2 ore).

- [ ] **Step 1:** int test: `SEND_FAILED recente sì, vecchio di 31 giorni no, SENT no`; `stale: acceso e ultimo successo 3 ore fa sì, 1 ora fa no, spento no`. Spec: chiavi mappate.
- [ ] **Step 2:** comandi int/unit delle anomalie → FAIL.
- [ ] **Step 3:** implementa query, service e pannelli dashboard («Avvisi e-distribuzione non inoltrati», «Avvisi e-distribuzione fermi»).
- [ ] **Step 4:** comandi → PASS; `ng serve` senza errori.
- [ ] **Step 5: Commit** `feat(anomalies): outage notices failed and stale`.

### Task 7: Pagina Impostazioni, guida e rilascio

**Files:**
- Create: `frontend/src/app/pages/outage-notices/outage-notices-page.component.ts`, `outage-notices.service.ts`
- Modify: `frontend/src/app/app.routes.ts` (`{path: 'outage-notices', component: …}`), `frontend/src/app/comp/sidebar/sidebar-menu.ts` (gruppo Sistema, solo `isAdmin`, «Avvisi e-distribuzione», icona `notifications_active`), `frontend/public/guida/guida.md` (+ `GUIDA_PER_PAGINA`), `CLAUDE.md` (paragrafo nel Dominio + modulo in `src/apis/`), `publiccode.yml` (v1.74.0), `docs/releases/v1.74.0.md`

**Interfaces:**
- Consumes: rotte del Task 5.

- [ ] **Step 1:** pagina sul modello di `invoice-import-tab.component.ts`: testo introduttivo, interruttore (disabilitato con motivo se non configurato o forzato off), «Leggi ora», «Invia di prova» (conferma), elenco destinatari (`app-simple-table` con rimozione confermata, campo email + Aggiungi), tabella ultimi 20 avvisi con etichette di stato («Inoltrato», «Non di e-distribuzione», «Invio fallito», «Date passate», «Doppione»), polling dello stato durante il giro come nell'import fatture.
- [ ] **Step 2:** guida: sezione «Avvisi di lavori e-distribuzione» (Cos'è, come si attiva: casella dedicata, indirizzo nel portale e-distribuzione, destinatari; cosa contiene l'inoltro; Problemi frequenti: invio fallito, fornitura non presente in UtenzePA, avviso non arrivato), data in testa; `docker exec utenzepa-frontend-1 sh -c "node scripts/check-guida.mjs"` → ok.
- [ ] **Step 3:** `docker exec utenzepa-frontend-1 sh -c "pnpm exec ng build --configuration production"` → ok; Playwright: pagina aperta con utente temporaneo, aggiunta e rimozione di un destinatario.
- [ ] **Step 4:** release notes (Changelog, `### Sicurezza` con la nota sulla casella in sola lettura e destinatari in Ccn, Aggiornamento con le variabili nuove e la migration), `publiccode.yml` v1.74.0.
- [ ] **Step 5: Commit, PR, merge, tag** `feat(outage-notices): settings page, guide (v1.74.0)`; `gh pr merge --auto`, poi `git tag -a v1.74.0 -m v1.74.0` e push.
