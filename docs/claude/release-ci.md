# Release, CI e GitHub

Dettaglio delle regole riassunte in `CLAUDE.md` (sezione "Git, CI e release").

## GitHub CLI

- Repo: `Comune-di-Montesilvano/UtenzePA`. Verificare con `gh repo view --json nameWithOwner`: un owner sbagliato in `--repo` non dà errore, restituisce liste vuote.
- In Git Bash un endpoint `gh api` con `/` iniziale viene riscritto come path MSYS ("invalid API endpoint"): ometterlo (`gh api orgs/...`).
- `gh pr checks -N --json statusCheckRollup` dà `detailsUrl` con il **job id**; `gh run view <id> --log-failed` vuole il run id (dal segmento `/actions/runs/<RUN_ID>/job/...`), altrimenti 404.
- Verificare un'immagine pubblicata: `gh api orgs/ORG/packages/container/NOME/versions --jq '[.[].metadata.container.tags] | map(select(index("vX.Y.Z")))'` (la prima versione è spesso `buildcache`).

## Branch protection e merge

- `main` protetta da un ruleset (non più branch protection classica): PR obbligatoria, merge solo squash dalla **merge queue**, check richiesti `dependency-review`, `backend`, `frontend`, `migrations`, `docker (backend, production)`, `docker (frontend, prod)`, `docker (tinn, production)`, `tinn`, `tinn-runtime`, `e2e`, `security-scripts`, `pnpm-audit (backend)`, `pnpm-audit (frontend)`, `trivy-fs`, `integration`, `changes` e la regola code scanning di CodeQL (i `trivy-image` di `security.yml` sono verdi per step su PR e coda: il gate delle immagini in coda è `docker (…)`) (la coda e l'auto-merge aspettano solo i check richiesti: un job nuovo che deve fare da gate va aggiunto al ruleset), no force-push/delete, 0 approvazioni umane (CI come unico gate). Push diretti rifiutati.
- Merge queue: i check girano sull'evento `merge_group` (commit temporaneo = `main` + PR), quindi `tests.yml` deve restare in ascolto di `merge_group`. `dependency-review` lì risulta saltato (conta come superato).
- Merge delle PR proprie: `gh pr merge N` la mette in coda (il metodo, squash, lo decide la coda: `--squash` dà solo un avviso; `--delete-branch` è rifiutato, il branch lo cancella GitHub dopo il merge con `delete_branch_on_merge`) (con check ancora in corso serve `--auto`); il merge vero lo fa la coda dopo i check sul commit unito.
- `gh pr merge` fallisce se lanciato da un worktree diverso da quello con `main` ("'main' is already used by worktree at ..."): eseguirlo dal worktree principale.
- Branch locale dopo il merge: `git checkout --detach origin/main` nel worktree che lo usa, poi `git branch -D`.
- `gh pr checks` subito dopo `gh pr create` risponde «no checks reported» per circa 30 s: aspettare, poi `--watch`.
- Mai `git add .`/`git add -A`: `.playwright-mcp/`, `.serena/`, `docker-compose.proxy.yml`, `proxy/` sono scratch locale non tracciato (finiti nei commit più volte, PR #78).

## CI (`tests.yml`)

- Solo PR e `merge_group` (niente push su `main`: la coda prova lo stesso albero). Ogni job: `harden-runner` in audit come primo step, `persist-credentials: false`, `timeout-minutes`. pnpm da `packageManager` (con hash) di ciascun `package.json` (`package_json_file`), le tre copie devono coincidere; Node = major di `FROM node:<major>-alpine` del backend.
- Backend: `lint:ci` (eslint senza `--fix`, spec esclusi), `type-check` (tsc con gli spec), `test:unit` con coverage, `build`. Coverage di backend e frontend nel summary della run (`scripts/ci/coverage-summary.mjs`), nessuna soglia.

- Frontend: `pnpm run lint` (angular-eslint, `eslint.config.js` con le regole spente motivate), `ng test --watch=false --coverage` (Vitest su jsdom con `@angular/build:unit-test`, niente browser), `pnpm run build`.
- `migrations`: MySQL 8 come service, `backend/scripts/check-migrations.sh N` (N = migration aggiunte rispetto alla base, minimo 1). Su un DB nuovo `schema:log` non è vuoto: le 18 differenze storiche (vecchio SYNCHRONIZE) stanno in `src/database/schema-drift.baseline.txt`; una differenza nuova (colonna o indice dimenticati nella migration) ferma la PR, una tolta richiede di aggiornare la baseline. Prima di questo job un'installazione nuova si fermava a `RealEstateContracts` (FK presente in `InitialSchema`, assente nel DB del Comune).
- `e2e`: carica le immagini del job `docker`, avvia `docker-compose.yml` con `IMAGE_TAG=ci` e secret usa e getta, aspetta `/health/liveness` (migration all'avvio), crea un Admin via SQL e lancia `e2e/` (Playwright: login dalla UI e ogni pagina principale senza errori JS né 5xx). In caso di errore: log dello stack nel job e artifact `playwright-report`.
- `dependency-review` (solo PR, in `security.yml`): dipendenze nuove o aggiornate con advisory high/critical; eccezioni = unione di `auditConfig.ignoreGhsas` di backend e frontend.
- Esegue `pnpm run build` su backend e frontend oltre a lint e test: un errore di tipo non preso da `ts-jest` (isolatedModules) può comunque rompere `nest build`.
- Job `docker` (matrice backend/frontend/tinn): build di `production`/`prod` con `pull: true` (cache letta dal `buildcache` pubblico, mai scritta), immagini salvate come artifact per `e2e` e `tinn-runtime`. Build, `e2e` e `tinn-runtime` solo in merge queue: sulla PR il job `docker` salta gli step (skip per step: un job matrice saltato non crea i check richiesti) ed `e2e`/`tinn-runtime` sono saltati a livello di job (saltato = verde per il ruleset). Un errore lì toglie la PR dalla coda. Job `changes` (`scripts/ci/changes.mjs`, test in `scripts/ci/test/`): PR o coda di sola documentazione (`docs/`, `*.md`, tranne `frontend/public/guida/guida.md`) = `backend`, `frontend`, `tinn`, `migrations`, `integration`, `e2e`, `tinn-runtime` saltati per job e `docker` per step (env `BUILD`), tutti verdi per il ruleset; `security-scripts` e `security.yml` girano sempre; diff non calcolabile = esegue tutto. `changes` è un check richiesto: se fallisse, i job che ne dipendono risulterebbero saltati, cioè verdi. Job `integration`: test d'integrazione (`pnpm run test:int`) su un servizio MySQL. Nessuna scansione qui: le immagini le scansiona `trivy-image` di `security.yml`.
- `security.yml` (PR, merge queue, push su main, ogni giorno alle 05:00 UTC): `pnpm-audit (backend|frontend)` e `trivy-fs` con vuln differenziali su PR e coda (fallisce solo un advisory assente dalla base; gate `scripts/security/diff-gate.mjs` preso dalla base, test nel job `security-scripts` di `tests.yml`), secret e misconfig sempre assoluti; `trivy-image (<app>)` costruisce e scansiona solo su main e nel giro giornaliero (assoluto, SARIF nella tab Security); su PR e in coda è verde per step. In coda la scansione (differenziale contro `:latest`, SARIF con la stessa categoria `trivy-image-<app>`) la fa il job `docker` di `tests.yml` sulla build usata da `e2e`: una sola build per immagine, con `PKG_REFRESH` come `release.yml`. Il check richiesto che blocca la coda per una CVE nuova è quindi `docker (<app>, <target>)`. Ferma una PR quando porta una CVE nuova o l'immagine base non è più aggiornata (nginx 1.28: nessuna immagine da marzo 2026). Eccezioni in `.trivyignore.yaml` (vuln con `expired_at` e `statement`; misconfig limitate con `paths`), stesso file per `release.yml`. `security-alerts.yml` (06:00 UTC e push su main): alert CodeQL/Trivy high/critical aperti su main = run rossa e issue aggiornata.
- CVE in locale prima della PR (Git Bash, `MSYS_NO_PATHCONV=1` per i volumi): `docker run --rm -v //var/run/docker.sock:/var/run/docker.sock -v "$PWD/.trivyignore.yaml:/ig.yaml" aquasec/trivy:0.76.1 image --scanners vuln --severity CRITICAL,HIGH --ignore-unfixed --ignorefile /ig.yaml <immagine>`.

- Immagini di Docker Hub tramite `mirror.gcr.io` (2026-12-17, dopo 429 su `auth.docker.io/token` dei runner condivisi senza login): `services:` col prefisso `mirror.gcr.io/library/` (job `mysql-image`, stesso digest del compose), `docker build`/`compose` col mirror del daemon (azione `.github/actions/docker-hub-mirror`, dopo il checkout; ricade su Docker Hub se il mirror non ha l'immagine), buildx con `buildkitd-config-inline` su `setup-buildx-action`. Fuori: `publiccode.yml validation` (azione Dockerfile costruita prima degli step, check non richiesto).

## Dockerfile: bug già incontrati (tag v1.0.1 rotto)

- Backend, stage `prod-deps`: `--ignore-scripts` semplice, non `--ignore-scripts=false` (farebbe girare il `prepare` di husky, che fallisce: "husky: not found"). bcrypt non ha bisogno di script (binario precompilato via node-gyp-build).
- Frontend: `pnpm run build` da solo — lo script è già `ng build --configuration production`, ripassare il flag dà "Schema validation failed: Data path must NOT have additional properties".
- Checkout Windows con `core.autocrlf=true`: gli `*.sh` in CRLF rompono lo shebang (`#!/bin/sh\r`, "20-runtime-config.sh: not found") se quel checkout è il contesto del `docker build`. Bloccato da `.gitattributes` (`*.sh text eol=lf`, v1.0.2): estenderlo se ricompare per altri tipi di file.

## Release

- Bump `softwareVersion`/`releaseDate` in `publiccode.yml` dentro la PR (v1.3.0 era stata taggata senza). Minor per feature con migration additiva.
- Note di rilascio (v1.58.3, OpenSSF Baseline OSPS-BR-04.01 e criterio `release_notes` del badge): `docs/releases/vX.Y.Z.md` nella stessa PR, per chi aggiorna (impatto per gli utenti, sicurezza, passi), non un elenco di commit; titoli `## Changelog` e `### Sicurezza` obbligatori (modello `docs/releases/README.md`). `scripts/release-notes.sh`: il job `security-scripts` controlla le note della versione di `publiccode.yml` (PR senza note = check rosso), `setup` di `release.yml` ferma un tag senza note prima della build, il job `github-release` (dopo `publish`) crea o aggiorna la release GitHub con note + digest + comando di verifica, «Latest» solo al tag più alto. Release GitHub prima della v1.58.2: solo v1.1.0 e v1.47.2 (riepilogo), i tag in mezzo non le hanno.
- Dopo il merge: `git tag -a vX.Y.Z -m "..."` + `git push origin vX.Y.Z` → `release.yml` pubblica `vX.Y.Z` e, solo se è il tag di versione più alto, `latest` su GHCR. Più tag pushati insieme girano in parallelo: senza quel controllo `latest` andava a chi finiva per ultimo (2026-10-27, backend su v1.50.0).
- `release.yml` (v1.58.1, stessa struttura di ComunicaPA): `build-push` (matrice backend/frontend/tinn) fa push **solo per digest**, Trivy (bloccante sui tag; sui rebuild gate di non regressione contro la `latest` attuale con `scripts/security/diff-gate.mjs`, issue «Vulnerabilità non risolvibile con un rebuild» per i residui), SBOM CycloneDX, attestazioni provenance e SBOM (`gh attestation verify`), firma keyless cosign del digest; `smoke` avvia `docker-compose.yml` con i digest firmati (tag locale `smoke`, segreti usa e getta) ed esegue `scripts/e2e-admin.sh`, `scripts/smoke-stack.sh`, Playwright di `e2e/` e il selftest tinn in sola lettura; solo dopo `publish` applica i tag (`imagetools create`). Uno smoke fallito lascia digest orfani, mai un tag spostato.
- Rebuild giornaliero di `main` (cron 04:30 UTC, dopo il giro dependabot delle 01:00 Europe/Rome): `scripts/rebuild-check.sh` cerca le cause per ogni immagine (a: commit su main dopo la revision di `latest`; b: patch di sistema; c: CVE HIGH/CRITICAL con fix) e ricostruisce solo se ne trova una (label `utenzepa.rebuild.reason`, esito nel summary). `workflow_dispatch`: `rebuild_latest` = rebuild forzato, `dry_run` = solo il controllo. Push `latest-YYYYMMDD` + `latest`, `APP_VERSION` = ultimo tag `v*` (`VCS_REF` = commit). I tag `vX.Y.Z` non cambiano mai. `PKG_REFRESH` = data del giorno invalida il layer `apk upgrade` dei Dockerfile (altrimenti congelato dalla cache registry). Nell'immagine backend npm/npx/corepack sono rimossi (CVE delle dipendenze bundled).
- Rebuild fermato da Trivy = regressione reale, `latest` resta sulla build precedente; dettaglio nella issue aperta dal job. A mano: `docker run --rm aquasec/trivy image --scanners vuln --severity CRITICAL,HIGH --ignore-unfixed ghcr.io/comune-di-montesilvano/utenzepa-<app>@<digest>`.
- Prima del deploy: `scripts/verify-images.sh vX.Y.Z` (firma cosign + provenance e SBOM con `gh`), oppure `VERIFY_IMAGES=true` nel `.env`: il servizio `verify-images` del compose verifica le firme e api/frontend/tinn partono solo se passa (serve HTTPS verso ghcr.io e Sigstore). La verifica guarda il tag nel registry: aggiornare sempre con `docker compose pull` (o «Re-pull image» in Portainer) prima di `up`, altrimenti può partire un'immagine locale più vecchia con lo stesso tag. `rebuild_latest` solo da main (da altri branch: `dry_run`); `latest` lo mette solo `tag_latest` (`flavor: latest=false`).
- Pulizia GHCR (`ghcr-cleanup.yml`, domenica 03:00 UTC): tiene `vX.Y.Z`/`latest`/`buildcache`, gli ultimi 30 `latest-YYYYMMDD`, i figli degli indici tenuti, firme e attestazioni (`sha256-<digest>`) delle immagini tenute e le versioni con meno di 6 ore; il resto è cancellato, digest orfani compresi. `workflow_dispatch` parte in dry-run.
- Immagine `utenzepa-tinn` (container facoltativo dell'import contabilità, v1.51.0): esce con ogni tag dalla matrice di `release.yml`. Primo rilascio v1.51.0; pacchetto GHCR da rendere pubblico (nasce privato: impostazioni del pacchetto → Change visibility), `tinn` nella matrice di `ghcr-cleanup.yml`. Nelle note di quel rilascio: profilo `COMPOSE_PROFILES=tinn` e variabili `TINN_*` (vedi `.env.example`).
- Spostare un tag dopo un fix: `git tag -d vX`, `git push origin :refs/tags/vX`, ricreare e ripushare (rifà partire `release.yml`). Sicuro solo senza consumer esterni noti.
- Migration che si fermano su dati da sistemare: i dati si sistemano solo in locale, quindi in produzione va importato il DB locale *prima* di aggiornare le immagini, altrimenti l'API resta giù al primo avvio (v1.9.0: `InvoiceBudgetChapterFk` fermata da 20 righe orfane; risolto con la stessa DELETE dalla shell del container MySQL, password in `$MYSQL_ROOT_PASSWORD`). Scriverlo nelle note di rilascio.

## Baseline CI/CD di ComunicaPA: checklist (2026-12-11)

Riferimento: `docs/ci-cd-security-baseline.md` di ComunicaPA. ✅ = fatto, ⚠️ = parziale, ❌ = gap dichiarato.

**Repository**
- ✅ `GITHUB_TOKEN` di default in sola lettura, non approva PR.
- ✅ Secret scanning + push protection. ❌ Pattern generici (non provider) spenti: gap dichiarato.
- ✅ Private vulnerability reporting, `SECURITY.md`. ✅ Dependabot security updates.
- ✅ CodeQL (default setup) su PR e main.
- ✅ `sha_pinning_required`, action consentite = GitHub + elenco.
- ✅ Branch cancellati dopo il merge, solo squash. ✅ Bot = GitHub App (`BOT_CLIENT_ID`/`BOT_PRIVATE_KEY`).

**Ruleset**
- ✅ `main`: PR obbligatoria, niente force-push/cancellazione, nessun bypass; 16 check obbligatori (test, integrazione, `changes`, migration, docker, e2e, tinn, sicurezza); merge queue; regola code scanning.
- ✅ Tag `v*` protetti (`release-tags`, solo admin).
- ❌ Review di una seconda persona: un solo maintainer, gap dichiarato.

**Workflow**
- ✅ `permissions: contents: read` in testa, scritture nei job. ✅ Action per SHA.
- ✅ `persist-credentials: false` su ogni checkout, input via `env:`, nessun `pull_request_target`.
- ✅ `harden-runner` in `block` su ogni job di `release.yml` (v1.71.5, come ComunicaPA): allowlist dal log DNS (`domain resolved:`) del post-step delle run in audit; Docker Hub con tutte le CDN dei layer (cloudflare, cloudfront, S3 `docker-images-prod.s3.dualstack.us-east-1.amazonaws.com`: cambia da una richiesta all'altra); `smoke` anche CDN Playwright e apt del runner (`install --with-deps`), Google Fonts e tile OSM caricati dal frontend nel Chromium. Host nuovo = job fallito su `blocked`: aggiungerlo all'allowlist del job. Gli altri workflow restano in `audit`.
- ✅ `timeout-minutes` e `concurrency`. ✅ Scansioni pesanti delle immagini solo in coda, su main e in release.
- ✅ Gate differenziali con script e base presi dalla base (`scripts/security/diff-gate.mjs`), test degli script (`security-scripts`) su copie fisse.

**Dipendenze**
- ✅ Lockfile congelato in CI. ✅ `pnpm-audit` HIGH+ e `dependency-review` sulle PR.
- ✅ Dependabot su npm (3 progetti), Docker, compose (mysql) e Actions, con cooldown (`tinn` usa solo pacchetti Debian della base: aggiornati dal rebuild con `apt-get upgrade`).
- ✅ Immagini base per digest, Trivy a versione fissa: `trivy-version-check.yml` (lunedì) apre una PR di aggiornamento (commit verificato col token della App, permesso `workflows`) dopo 30 giorni dall'uscita, mai in auto-merge; pnpm/corepack con PR da `toolchain-version-check.yml` (auto-merge nella stessa major), LTS mysql con issue. ✅ Trivy fs (segreti, misconfig). ✅ `publiccode-validate.yml` con i controlli esterni del parser (logo e screenshot ora pubblicati con URL assoluti).
- ✅ Eccezioni motivate e limitate (`.trivyignore.yaml` con `expired_at`/`paths`, override `pkg@<versione`).
- ✅ Correzione autonoma (`security-autofix.yml`, script e `autofix.config.json` in `scripts/security`): HIGH/CRITICAL a 48h, LOW/MEDIUM a 30 giorni, anche devDependencies, provenienza, merge queue, file consentiti; refresh notturno dei lockfile (30 giorni) con commit verificato.
- ✅ `requeue-green-prs.yml` (da ComunicaPA): a fine Test/Sicurezza su PR e ogni ora accoda nella merge queue le PR con auto-merge attivo, check verdi e `CLEAN` ma fuori coda (GitHub a volte non le accoda se l'auto-merge è stato attivato prima dei check), con disattivazione + riattivazione dell'auto-merge (`gh pr merge N` con l'auto-merge già attivo esce 0 senza accodare) e token della App; PR senza auto-merge mai toccate.

**Release**
- ✅ Build solo in CI; Trivy bloccante sui tag, non regressione sui rebuild.
- ✅ Push per digest, tag solo dopo lo smoke; firma cosign + provenance + SBOM attestati.
- ✅ Smoke dello stack con le immagini firmate. ✅ Pulizia dei digest orfani (`ghcr-cleanup.yml`).
- ❌ SLSA livello 3 (builder isolato): gap dichiarato, provenance dal runner GitHub.

**Deploy e runtime**
- ✅ Verifica firme (`verify-images`, `VERIFY_IMAGES=true`; `scripts/verify-images.sh`). ✅ Rollback = tag precedente (`IMAGE_TAG`).
- ✅ Non-root (tinn scende a uid 1000; mysql dall'entrypoint), `cap_drop: ALL`, `no-new-privileges`, sola lettura con tmpfs/volumi.
- ✅ Segreti obbligatori `${VAR:?}`. ✅ Solo il frontend pubblica una porta.

**Governance**
- ✅ `CONTRIBUTING.md` (test di regressione per ogni fix), template PR con checklist.
- ⚠️ Scorecard attivo con badge; badge OpenSSF Best Practices da registrare su bestpractices.dev (account dell'organizzazione).
- ✅ Alert aperti controllati ogni giorno (`security-alerts.yml`).
- ❌ Fuzzing/property-based sugli input non fidati (import SDI, CSV contabilità): seconda fase dei test, insieme ai test d'integrazione.
