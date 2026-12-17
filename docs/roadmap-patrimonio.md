# Roadmap: estensione del perimetro di UtenzePA al patrimonio

Aggiornata: 2026-12-17

Obiettivo: portare UtenzePA da gestionale delle utenze a gestionale del **patrimonio** comunale (immobili, contratti, impianti, inventario), sfruttando i dati già presenti in `W:\PATRIMONIO`.

Ogni voce qui sotto è **da approfondire**: prima di implementarla serve il solito giro domande → spec in `docs/superpowers/specs/` → piano. Le fonti sono già convertite in JSON (non committate, contengono dati reali):

- `.audit-w/immobiliare/inventory.json`: inventario file di `W:\PATRIMONIO\4_IMMOBILIARE` (22.275 file, solo metadati)
- `.audit-w/immobiliare/excel/`: 688/689 fogli di calcolo di `4_IMMOBILIARE` in JSON (`_index.json` → percorso originale)
- `.audit-w/excel/`: fogli di calcolo di `W:\PATRIMONIO\2_ UTENZE` in JSON
- `.audit-w/contratti/`: 135 fogli di calcolo di `W:\CONTRATTI\CONTRATTI` (ufficio contratti) in JSON
- `.audit-w/*_CF-00193460680_Anno-2025.xlsx`: censimento beni PA al MEF 2025 (fabbricati, terreni, variazioni di proprietà, compendi), scaricati dal portale MEF

I PDF (circa 12.000) non sono stati estratti: si leggono solo su richiesta, per cartelle mirate.

## Ordine proposto

| # | Funzione | Stato |
|---|---|---|
| 1 | Contratti immobiliari (unificazione Concessioni) | fatto, v1.7.0 (dati: registro ripulito e import fonti sul DB locale; registri di `W:\CONTRATTI` importati il 2026-10-11, 339 contratti; tutto da portare in produzione) |
| 2 | Inventario patrimoniale e catasto | parziale: unità catastali, consistenza, natura giuridica, vincoli, Id MEF e dati MEF calcolati in v1.19.0 (import MEF sul DB locale); restano export MEF e trasparenza, terreni, campi MEF mancanti, catasto da SIT |
| 3 | Impianto unificato | fatto, v1.7.0 (immobili convertiti in impianti e consistenze 2025 importate sul DB locale, da portare in produzione) |
| 4 | Complessi | fatto, v1.18.0–v1.20.2 (fisici e amministrativi, tipi di compendio MEF, in mappa); **prossimo: condomini veri** (immobili comunali in condominio, quote e spese) come tipo particolare di complesso, dall'analisi di `06_CONDOMINI` e dei 36 file delle case comunali |
| 5 | Aree verdi | da approfondire |
| 6 | Fatture per utenza | fatto, v1.10.0 (fatture ACA 2025–2026 caricate sul DB locale; il 2026-10-16 importate dal registro della contabilità 4.676 fatture luce/gas 2025–2026; tutto da portare in produzione; import dalla PEC SDI: parte 1 in v1.35.0 (collegamento e stato SDI), parte 2 in v1.36.0 (pattern per fornitore, creazione e arricchimento fatture, consumi); v1.37.0 consumo e matricola dalla Causale (A2A), matricola completata o bloccante, note di credito già negative; v1.38.0 consumo e matricola dal testo del PDF; restano conguagli) |
| 7 | Contratti di servizio e manutenzione | da approfondire (ditte esterne sugli impianti; i gestori manutenzione sono stati sostituiti in v1.9.0) |
| 8 | Permessi di scrittura granulari | da approfondire |
| 9 | Soggetti terzi (controparti + fornitori) | fatto, v1.8.0 (pulizia dati fatta sul DB locale; restano CF delle persone, P.IVA Open Fiber, 2 locatori SPRAR) |
| 10 | Tipologie contrattuali ARERA (al posto delle finalità d'uso) | fatto, v1.8.0 (valorizzazione delle tipologie sul DB locale da fare) |
| 11 | Aggregati utenze (da eliminare) | fatto, v1.8.1 (funzione assegnata a 118 immobili sul DB locale; 7 senza funzione, 10 utenze SPRAR senza capitolo SPRAR da girare alla ragioneria) |
| 12 | Costi a carico calcolato | fatto, v1.8.1, con volture; dalla v1.33.0 lo stato «A carico di» deriva dallo storico dell'utenza (voce 22) |
| 13 | Schede entità: rifiniture | fatto in v1.11.2 (restano 3 verifiche E2E) |
| 14 | Schede di fornitori, capitoli, fatture | fatto in v1.14.0 (scheda capitolo; fornitori e fatture già fatti) |
| 15 | UI e identità (elenchi, filtri, dark mode, sidebar, nome) | elenchi, filtri, segnalazioni e sidebar fatti in v1.11.0; creazione al volo dalle schede ("+" sulle select, "Nuovo …" sui collegamenti); dark mode in v1.17.0; nome da approfondire |
| 16 | Dashboard e mappa | mappa a livelli in v1.11.0 (filtri a perimetro, inattivi nascosti, ricerca nel Comune); dashboard per ultima |
| 17 | Impegni di spesa (contratto ↔ capitolo) | fatto, v1.10.0; v1.47.0 impegni reali (numero anno/num/sub, N-N con i contratti, consumo automatico in ordine di numero, rimanenza, elenco e scheda; scheda convenzione CONSIP); import impegni e capitoli 2026 dalla contabilità da fare dopo il rilascio |
| 18 | Pulizia entità e incongruenze del modello | fatto: parte 1 v1.9.0 (tabelle morte, aggregati immobili, gestori manutenzione → manutenzione calcolata), parte 2 v1.9.1 (campi doppi) |
| 19 | Allegati di contratti, immobili e impianti | fatto, v1.22.0 (allegati e atti; utenze e complessi, ricerca nei PDF e firma digitale rimandati) |
| 20 | Assestato dei capitoli e disponibilità | fatto in v1.14.0 (mandati non ancora) |
| 21 | Scadenzario degli obblighi dell'immobile | da approfondire (per gli impianti già fatto: verifiche obbligatorie per legge v1.29.0, scadenze degli estintori v1.24.0) |
| 22 | Storico di attivazione delle utenze | fatto, v1.33.0 (storico di attivazioni, cessazioni, volture e reintestazioni; decisioni per utenza sul contratto immobiliare; dati da portare in produzione con la migration) |
| 23 | Letture stimate | fatto (v1.34.0) |
| 24 | Stima e previsione della spesa | in corso: fabbisogno per convenzione in v1.56.0, capitoli per destinazione di spesa in v1.62.0 (rilascio a), pagina «Fabbisogno» per tipo di utenza in v1.63.0 (rilascio b, design `docs/superpowers/specs/2026-11-30-fabbisogno-per-tipo-design.md`, sostituisce il fabbisogno della convenzione); restano canoni a corpo, impegni non di fornitura, avvisi via email (voce 27) |
| 25 | Nuovo contratto che sostituisce più contratti | fatto, v1.47.1 (tab Utenze: «Collega le utenze di un contratto», non attive escluse salvo spunta; chiusura automatica dei contratti sostituiti non prevista) |
| 26 | Import giornaliero dalla contabilità (Tinn) e impegni pluriennali | fatto, v1.48.0–v1.53.0 (quattro fasi, stato del pagamento, note di credito) |
| 27 | Avvisi attivi (riepilogo periodico via email) | da approfondire (fase 2 del piano) |
| 28 | Registro degli interventi di manutenzione | da approfondire (fase 4 del piano) |
| 29 | Costo totale dell'immobile | da approfondire (fase 4 del piano) |
| 30 | Energia: indicatori e confronto tra edifici | da approfondire (fase 5 del piano) |

## Piano a lungo termine (2026-11-11)

Direzione: l'app oggi è un registro (dice cosa c'è e cosa è successo, e bisogna andare a guardare). Deve diventare uno strumento che **avvisa**, poi **prevede**, poi **produce gli adempimenti**. Cinque fasi, in quest'ordine di priorità (deciso dall'utente). Ogni fase è un progetto a sé: giro domande → spec → piano quando la si apre, non prima; il contenuto qui sotto è il perimetro, non il design.

| Fase | Tema | Voci | Fatta quando |
|---|---|---|---|
| 1 | Previsione della spesa | 24, residui della 6, parte spesa della 16 | per ogni capitolo e impegno si vede la proiezione a fine esercizio e l'avviso arriva prima dello sforamento; a fine anno l'app propone il fabbisogno dell'esercizio successivo |
| 2 | Scadenzario unico e avvisi attivi | 21, 27, parte «cose da fare» della 16 | tutte le scadenze stanno in un solo calendario e chi deve agire lo sa senza aprire l'app |
| 3 | Inventario e adempimenti | 2, 4 (condomini), 5 | l'invio al MEF e la pubblicazione in Amministrazione trasparente escono dall'app senza fogli di calcolo |
| 4 | Manutenzione e costo totale dell'immobile | 7, 28, 29 | di ogni immobile si sa quanto costa in un anno e chi ne cura ogni impianto |
| 5 | Energia | 30 | gli edifici che consumano troppo rispetto ai simili si vedono da soli |

**Fase 1, previsione della spesa.** È l'obiettivo dichiarato sulla spesa (voce 26: programmare e accorgersi in tempo, non replicare la contabilità) e i dati ci sono da poco: fatture dalla PEC, impegni, assestati e pagamenti da Tinn, consumi giornalieri. Dentro: proiezione a fine esercizio per capitolo e impegno dallo storico e dai consumi; soglie di avviso; stima del fabbisogno dell'esercizio successivo (voce 24); conguagli e note di credito su periodi già fatturati (residuo della voce 6), perché sporcano lo storico su cui si proietta; verifica sui dati reali che i contratti a corpo e la telefonia (righe senza utenza, v1.45.0) entrino bene nella spesa per capitolo. Fuori: funzioni contabili (FPV, riaccertamenti, cassa).

**Fase 2, scadenzario unico e avvisi attivi.** Le scadenze esistono già ma sparse: contratti immobiliari (scadenza, preavviso, rinnovo tacito), contratti di fornitura, convenzioni CONSIP, verifiche degli impianti, attivazioni, cessazioni e volture in sospeso. Dentro: obblighi dell'immobile (voce 21: CPI/SCIA, APE e simili, sul modello delle verifiche degli impianti); un calendario unico con filtro per area; riepilogo periodico via email a chi deve agire (voce 27, col mailer già presente); dashboard delle anomalie come elenco di cose da fare (voce 16). Da decidere nel design: chi riceve cosa, frequenza, se gli avvisi passano da comunicaPA.

**Fase 3, inventario e adempimenti.** La più grossa e la più legata alla pulizia dei dati; conviene spezzarla in rilasci. Ordine interno proposto: campi MEF mancanti sull'immobile ed export MEF (voce 2, «Da fare prima dell'export MEF»); terreni, provenienza del bene; export per Amministrazione trasparente (patrimonio immobiliare, canoni versati e percepiti: i contratti immobiliari ci sono già); foglio e particella da SIT; condomini (voce 4, dall'analisi di `06_CONDOMINI`); aree verdi (voce 5). Valori e ammortamento restano fuori finché la ragioneria non dice altro.

**Fase 4, manutenzione e costo totale dell'immobile.** Contratti di servizio e manutenzione sugli impianti (voce 7: ditta, ambito, costo, scadenza, determina), che entrano nello scadenzario della fase 2 e sostituiscono la spunta «Manutenzione inclusa» dove serve; registro degli interventi per impianto e immobile (voce 28: data, ditta, esito, verbale allegato; niente gestione dei ticket); nella scheda immobile il costo annuo completo (voce 29): utenze, manutenzione, canoni passivi, spese condominiali, calcolato e mai salvato come la spesa di oggi. Dipende dalla fase 3 per i condomini.

**Fase 5, energia.** Solo lettura di dati già presenti: consumo e costo per metro quadro e per funzione, confronto tra edifici simili, consumi fuori norma (perdite d'acqua, impianti lasciati accesi) sul modello delle statistiche del capitolo (v1.52.0), produzione del fotovoltaico. La superficie sull'immobile c'è già: prima di partire contare quanti immobili la hanno. Da decidere nel design: se servono dati esterni (gradi giorno, APE).

**Già fatto, da non rifare** (confronto col codice alla v1.54.1, 2026-11-11):

| Fase | C'è già | Manca |
|---|---|---|
| 1 | barra del capitolo e dell'impegno (fatturato, rimanenza, da impegnare), segnalazioni «Oltre l'assestato» e impegni «Sforati», `POST /spending/budget-check`, presunto annuo per utenza e totali presunto/effettivo a 12 mesi per capitolo, statistiche delle utenze del capitolo con le fuori norma (v1.52.0), note di credito dalla contabilità (v1.53.0), righe senza utenza sul contratto (v1.45.0) | tutto ciò che guarda avanti: proiezione in euro a fine esercizio, avviso prima dello sforamento, fabbisogno dell'esercizio successivo; conguagli sui consumi |
| 2 | riquadri in dashboard, ognuno per conto suo: contratti di fornitura in scadenza, convenzioni CONSIP, contratti immobiliari, verifiche degli impianti; verifiche obbligatorie mancanti e presidi scaduti nelle segnalazioni | obblighi dell'immobile, vista unica, qualsiasi avviso via email (oggi la posta parte solo per OTP e reset password) |
| 3 | unità catastali, consistenza e superfici, natura giuridica (copre demaniale / indisponibile / disponibile), vincoli, federalismo, confiscati, Id MEF, utilizzo, tipologia e finalità MEF calcolati, segnalazioni di catasto e Id MEF, complessi con i tipi di compendio | ogni export (MEF, trasparenza), terreni, tipologia MEF per singolo immobile, valore di mercato e gli altri campi MEF mancanti, catasto da SIT, condomini, aree verdi |
| 4 | solo «Manutenzione a carico di» calcolata dalle due spunte; determine di manutenzione importate come atti | tutto: contratti di servizio, interventi, costo totale |
| 5 | consumi giornalieri, costo unitario e fuori norma dentro il capitolo, penali per energia reattiva, dati tecnici elettrici, superficie sull'immobile (`area_sqm`) | indicatori per metro quadro e per funzione, confronto tra edifici, produzione del fotovoltaico |

Conseguenze: la fase 5 non aspetta più la fase 3 per le superfici (il campo c'è; conta quanti immobili lo hanno compilato); nella fase 3 la classificazione patrimoniale è già la natura giuridica; i permessi (voce 8) sono fermi ai tre ruoli.

**Trasversali**, senza fase propria:

- **Permessi per area (voce 8)**: da fare appena un secondo ufficio scrive nell'app; al più tardi prima della fase 3, quando entra l'inventario.
- **Dashboard (voce 16)**: non un rifacimento unico; ogni fase porta i suoi indicatori (spesa nella 1, cose da fare nella 2, patrimonio nella 3).
- **Nome nuovo (voce 15)**: da decidere prima della fase 3, quando il patrimonio pesa più delle utenze.
- **Riuso da altri enti**: ogni funzione nuova nasce opzionale e senza valori dell'ente nel codice, come l'import della contabilità.

L'ordine delle fasi e i cinque temi sono decisi; il contenuto di ogni fase, l'ordine interno della fase 3 e la collocazione delle voci trasversali sono una proposta da confermare quando si apre la fase.

I dati si correggono solo sul DB locale; la produzione si allinea con export del DB locale e import (nessuno script o migration di dati).

Ordine di lavoro concordato (2026-10-02): prima i dati (9–12, 6), poi l'UI (13–15), poi complessi e catasto (4, 2), per ultime mappa e dashboard (16). La mappa non si tocca finché non ci sono i complessi.

Gli impianti (3) sono stati anticipati: circa 240 "immobili" Access sono in realtà impianti (punti luce, fontane, pompe, semafori), e separarli prima rende pulita l'anagrafe su cui poggerà l'inventario (2).

## 1. Contratti immobiliari

Registro unico di locazioni, concessioni, comodati, assegnazioni di alloggi, occupazioni di suolo, attivi e passivi, con scadenzario, rinnovo tacito e preavviso. Unifica il modulo Concessioni (oggi misto di contratti, destinazioni d'uso e note di verifica). Dettagli nella spec.

**Non si fa (decisione utente 2026-10-20): un solo caso d'uso, non vale una feature.** Il condominio del contratto 2447 è solo il soggetto terzo locatore (nessuna entità condominio); l'antenna resta fuori anagrafe e il contratto senza immobile. Analisi originale: **Rimandato (richiesta utente 2026-10-02, da riprendere quando ci saranno dati da collegare): contratti collegati agli impianti.** Un contratto immobiliare oggi si collega solo a immobili, ma l'oggetto può essere un impianto: esempio reale, un contratto con un condominio per un'antenna della Polizia Locale, senza l'antenna in anagrafe. Serve: tipo d'impianto "Antenna / ripetitore", collegamento contratto ↔ impianti N-N (come `utilizer_grant_assets`, tab nella scheda), anomalia in dashboard "Contratti immobiliari senza immobile né impianto" al posto di quella attuale (73 contratti senza immobile al 2026-10-02). Caso reale già nei dati: contratto 2447 (locazione passiva di area condominiale per un ponte radio della Polizia Locale, senza immobile). PR separata; design già abbozzato (tipo `ANTENNA`, tabella `utilizer_grant_plants`, tab Impianti nella scheda contratto e Contratti nella scheda impianto).

**Import dai registri dell'ufficio contratti (2026-10-11, solo DB locale).** Fonti in `W:\CONTRATTI\CONTRATTI`: riepilogo locazioni passive (con i fogli delle versioni precedenti), locazioni attive e demaniali, registro comodati e comodati associazioni, locazioni SPRAR, elenco alloggi comunali. Script e report in `.audit-w/contratti_*.py` / `contratti_report.md` (dati personali, non committati); backup delle tabelle prima dell'import in `.audit-w/backup_contratti_2026-10-11.sql`. Esito: 127 → 339 contratti, 137 soggetti nuovi, 84 collegamenti a immobili (catasto o indirizzo univoco; gli immobili non trovati sono scritti nelle note del contratto).

- Regole: storico completo (anche scaduti); a parità di contratto vincono le date e i canoni del file, salvo fonti DB più recenti (mercatino ittico, canoni idrici, adeguamento ISTAT, rinnovi con scadenza successiva); i fogli storici delle passive riempiono solo i campi vuoti; esiti → stato (reso → restituito, risolto/recesso/deceduto → cessato, legale/sfratto → contenzioso); comodati di beni mobili (auto, scuolabus, carri ferroviari, rete gas) esclusi.
- Elenco alloggi comunali: se l'assegnatario ha una locazione attiva, arricchisce quella (canone attuale, catasto, immobile); gli altri 6 sono assegnazioni figlie della concessione 1961 all'Azienda Speciale. Nucleo familiare non importato.
- Da verificare: parti diverse tra DB e file su 2219, 2466, 2475, 2489, 2490, 2499 (lasciate quelle del DB); 2232 doppione di 2452 (stesso Rep. 3763); abbinamenti decisi a mano 2219 (Reg. 1/2017, via Adige 12) e 2220 (Reg. 39/2025, via Vestina 401); 18 contratti senza parti (già prima dell'import).

## 2. Inventario patrimoniale e catasto

Fonti (`4_IMMOBILIARE/ricostruzione immobili/`):

| Fonte | Righe | Contenuto |
|---|---|---|
| `elenchi patrimonio erika 21.7.2022/registri imm xls 2021 montesilvano.xls` | 2.016 | schede patrimoniali: ID scheda, fabbricato/terreno, stato patrimoniale, aliquota di ammortamento |
| `elenchi patrimonio erika 21.7.2022/trasp terr 2021 montesilvano.xls` | 1.605 | terreni: cespite, classificazione, superficie, foglio, particella |
| `elenchi patrimonio erika 21.7.2022/trasp fabb 2021 montesilvano.xls` | 144 | fabbricati con unità immobiliari, classificazione, mq |
| `elenchi patrimonio erika 21.7.2022/trasp 2021 strade montesilvano.xls` | 159 | strade: tipo, classificazione |
| `adempimenti/MEF/inventario per adempim MEF 2016 ORIG.xls`, `2017 LAVORI PER INVIO MASSIVO MEF.xlsx` | 1.636 | censimento annuale beni PA al MEF |
| `adempimenti/TRASPARENZA/immobili 2016 per trasparenza.xlsx` | 544 | Amministrazione trasparente, sez. 14.1 patrimonio immobiliare |
| `ELENCO FASCICOLI ARCHIVIO_ LAVORO STAGISTA 2018/*` | ~130 | alloggi ERP, locali cabine/sollevamenti, terreni e strade non accatastate |
| `FONTE URBANISTICA/GEOM DI LORITO/cessioni aree 2002–2008` | ~380 | aree cedute al Comune da lottizzazioni |
| MEF 2025, `BeniImmobili-Fabbricati_…` | 146 | fabbricati: coordinate catastali (`F646:sez:foglio:particella::sub`), indirizzo, GPS, tipologia, superfici, natura giuridica, utilizzo (86 dati a terzi) |
| MEF 2025, `BeniImmobili-Terreni_…` | 1.367 | terreni: coordinate catastali, indirizzo, superficie, natura giuridica, utilizzo |
| MEF 2025, `Variazioni-Proprietà_…` | 55 | rettifiche di acquisizione/cessione 2025 (51 terreni, 4 fabbricati) |
| `W:\CONTRATTI\CONTRATTI\Scritture private varie\patrimonio.xlsx` | 1.636 | censimento del patrimonio: foglio, particella, subalterno, indirizzo, specifica del bene |

Il MEF 2025 è la fonte più recente e ufficiale per catasto e natura giuridica: candidata a chiave della riconciliazione. Oggi solo 58 immobili su 190 hanno foglio e particella; nell'import contratti il catasto dei beni a terzi è stato usato come ponte verso l'indirizzo.

**Import MEF fatto (2026-10-12, DB locale; produzione via export).** Fonti in più: `ConfrontoCatasto-Fabbricati_…_31-12-2025` (esito al catasto, categoria, indirizzo e titolari per bene), `BeniImmobili-Fabbricati_…_2024` (14 beni in locazione passiva, spariti nel 2025), open data MEF Abruzzo 2023 (unica fonte con l'**ID compendio per bene**). Esito: 247 immobili, 144 con Id MEF, 170 con catasto (194 unità), 10 complessi (5 compendi MEF, di cui i 3 istituti comprensivi amministrativi). Casi aperti nei report per i colleghi (`.audit-w/da_verificare_colleghi.md`, `.audit-w/da_verificare_contratti.md`, non versionati).

Da fare prima dell'**export MEF**:

- **tipologia e finalità MEF per immobile**: oggi derivano dalla funzione, ma il MEF le dichiara bene per bene e per alcune funzioni non coincidono (Cultura ed eventi: palazzo storico e teatro; Sicurezza e soccorso: ufficio, ospedale, caserma; Sociale, Associazioni). Serve un campo sull'immobile che prevale sulla funzione, riempito dai dati MEF di ogni bene;
- campi MEF non presenti nell'app: valore di mercato e anno della stima, segnalazione per cessione/valorizzazione, codice del bene non accatastato (7 beni), consistenza catastale; la rendita catastale non c'è in nessuna fonte;
- le **locazioni passive** non sono più dichiarate dal 2025: l'export deve includerle (sezione detenzione);
- numeri del MEF in formato italiano (`1.158,75`): punto delle migliaia, virgola dei decimali;
- contratti di W:\CONTRATTI con catasto scritto con le virgole (`FG,16 P,494 sub 6`): un parser rigido non li legge.

Da approfondire:

- terreni come nuova tipologia di bene (oggi l'app ha 477 immobili e quasi nessun terreno);
- unità immobiliari catastali (foglio/particella/subalterno) distinte dall'immobile "gestionale";
- classificazione patrimoniale (demaniale, indisponibile, disponibile) e stato;
- valori e ammortamento: probabilmente fuori scope (contabilità economico-patrimoniale della ragioneria), da chiarire;
- export generati dall'app per il censimento MEF e per la trasparenza;
- provenienza del bene: federalismo demaniale, beni confiscati (via Adige 12/14, via L'Aquila 11/13), acquisti, cessioni da lottizzazione;
- riconciliazione con i 477 immobili attuali (chiave: catasto + indirizzo);
- **foglio e particella automatici da SIT**: ricavarli dalle coordinate dell'immobile invece di inserirli a mano (tab Catasto della scheda). Il geoportale comunale https://montesilvano.geoportal.it/ è Autodesk MapGuide (viewer `cassini/mapguide.aspx`), senza servizi OGC visibili dalla home: individuare layer catasto ed endpoint (WMS/WFS, mapagent) dalle richieste di rete del viewer o dall'ufficio SIT. Alternativa da verificare: WMS cartografia catastale dell'Agenzia delle Entrate (INSPIRE, licenza aperta) con `GetFeatureInfo`. Uso: proposta con conferma dell'utente (singola o batch), mai sovrascrivere dati inseriti a mano; il subalterno non è ricavabile.

## 3. Impianto unificato

Generalizzare `thermal_plants` (v1.6.0) in un'entità **Impianto** con tipo e dati specifici, sempre legata all'immobile, con **scadenzario delle verifiche periodiche** e avvisi in dashboard. Da non confondere con la tipologia di immobile "Impianto" (v1.3.0): chiarire il naming.

Fonti (`4_IMMOBILIARE/01_CONSISTENZE_CENSIMENTI/CONSISTENZE 2025/`, salvo dove indicato):

| Tipo | Fonte | Contenuto |
|---|---|---|
| Termico | già in app (46 impianti) | potenza, VVF/INAIL, climatizzazione |
| Ascensori | `02_CONSISTENZA ASCENSORI 2025/0 REGISTRO ascensori comunali.xlsx` + schede anagrafiche | ~10 impianti, matricola, collaudo, costruttore, scadenzario verifiche periodiche 2024–2025 |
| Antincendio | `01_CONSISTENZA ANTINCENDIO 2025/` | ~50 edifici: estintori (matricola, tipo, kg, carica), idranti, naspi, attacchi VVF; schede con corpi scaldanti e destinazione d'uso dei locali |
| Fotovoltaico | `04_CONSISTENZA IMPIANTI FOTOVOLTAICI/` | 1 impianto (Trisi, 17 kWp, convenzione GSE SSP) |
| Pubblica illuminazione | `03_AREE_STRADE_e_P.ILL/3_ ILLUMINAZIONE PUBBLICA/3_2005_2014_CPL/` | 8.371 punti luce, 123 quadri (2014); contratto ENGIE 2024–2033 in `1_2024_2033_ENGIE/` |
| Semafori | `06_CONSISTENZA P.I - SEMAFORI/` | ~14 impianti semaforici e contabici |
| Fontane | `07_ FONTANE/`, `03_AREE.../8_ FONTANE _PRESE ACQUA/` | 34 fontane con contratto di manutenzione, contatori |

Da approfondire: livello di dettaglio (impianto intero vs componenti, es. singolo estintore o singolo punto luce), verifiche obbligatorie per tipo (periodicità di legge), legame con i contratti di manutenzione (voce 7).

Rifiniture aperte (dalla revisione finale del codice, 2026-10-02, rimandate):

- ~~dialog impianto: cambiando tipo, i campi dei dati tecnici nascosti mantengono la validazione~~ (risolto in v1.7.1: il gruppo del tipo non corrente è disabilitato);
- ~~`GET /plants/:id` su impianto eliminato risponde `null` → il dialog aperto da `/plants?selectedId=<eliminato>` va in errore~~ (fatto 2026-10-19: 404, il dialog mostra «Impianto non trovato»);
- presidi antincendio non rimossi se il tipo cambia via API diretta (la UI blocca il cambio);
- impianti dismessi contati nel riepilogo verifiche e in "impianti senza posizione";
- periodicità proposte nel tab Verifiche calcolate solo all'apertura del dialog (non seguono cambio tipo/potenza);
- dialog utenza carica l'elenco impianti con tutte le relazioni solo per la select (endpoint leggero di opzioni);
- codice impianto non ripulito dagli spazi in modifica via API diretta se uguale all'attuale;
- **presidi antincendio spuri dall'import**: in ogni impianto antincendio la nota "(collaudo ogni 6 anni…)" è stata importata come 2 "estintori", più la tabella riassuntiva superfici/piani dell'impianto 354. Criterio: `equipment_type='EXTINGUISHER' AND (agent IS NULL OR agent NOT IN ('polvere','co2')) AND capacity IS NULL` (88 righe). Soft-deleted sul DB locale (2026-10-02).

## 4. Complessi

**Fatto in v1.18.0–v1.20.2** (2026-10-12): entità `complexes`, fisica (un pin in mappa) o amministrativa (es. istituto comprensivo con i suoi plessi, mai in mappa), tipo di compendio MEF, un immobile in al massimo un complesso (`assets.complex_id`). **Condomini** (decisione utente 2026-10-19): tipo particolare di complesso; quali dati in più servano (quote, spese, amministratore come soggetto terzo…) si decide dall'analisi dei file di `06_CONDOMINI` e dei 36 delle case comunali. Testo originale sotto.

Entità che raggruppa immobili gestiti come un tutt'uno (plesso scolastico, cimitero, stadio, "Edificio con 6 alloggi contrada giardino"). Non è una tipologia (v1.3.0 ha 4 tipologie fisse, l'utente ha escluso "Struttura" e "Altro"). Semi: `assets.associated_building`; abbinamento istituto scolastico → plesso dal report di pulizia delle concessioni (voce 1); compendi MEF 2025 (`Compendi_…`: 5, cioè impianto sportivo di via Senna, alloggi Carabinieri via Agostinone, istituti comprensivi Silone, Rodari e Delfico, con il numero di immobili di ciascuno). Da fare prima di rimettere mano alla mappa (voce 16).

## 5. Aree verdi

Fonti (`03_AREE_STRADE_e_P.ILL/1_AREE VERDI/MANUTENZIONE VERDE/`):

- `Aree Verdi in Global lotto 1.xls`: 581 aree verdi (codice, nome, stato, mq, quartiere, ID Global);
- `GIS aggiornato 23-01-2013 excel 2003.xls` e `A3 GIS aggiornato 23-01-2013 PARCHI.xls`: superfici per strada/parco divise in prati, aiuole, scarpate, aree pedonali.

Da approfondire: area verde come tipo di bene con superfici per tipologia, legame con il contratto di manutenzione del verde.

## 6. Fatture per utenza

Fatto in v1.10.0 insieme alla voce 17: spec `docs/superpowers/specs/2026-10-05-fatture-per-utenza-impegni-design.md`. Fattura = testata (fornitore, totale documento IVA inclusa, imponibile facoltativo) + righe per utenza (importo IVA inclusa, impegno, periodo, consumo, codice fornitura, tutto facoltativo tranne l'importo); spesa calcolata per utenza, immobile e capitolo; anomalie "Fatture su utenze cessate", "Utenze con capitolo non impegnato sul contratto", "Righe fattura senza utenza". Dati sul DB locale (2026-10-05): 490 fatture ACA 2025–2026 con una riga ciascuna (utenza dal codice servizio, impegno da capitolo e anno della fattura; 324 totali a 3 decimali arrotondati a 2), fornitore valorizzato sulle 185 fatture esistenti. Restano: import FatturaPA/tracciati dei fornitori (anteprima, abbinamento per P.IVA e POD/PDR, deduplica), consumi da fattura nel tab Consumi (`ConsumptionSource.INVOICE`), righe delle 185 fatture storiche (2019–2023, solo testata). 

Gotcha per l'import FatturaPA (da una fattura elettronica A2A luce, 2026-10-05):

- una fattura = un POD e un mese, con 4 `DettaglioLinee` (vendita energia, uso rete, oneri di sistema, imposte), tutte con periodo e POD in `AltriDatiGestionali` (`TipoDato` = POD): diventano 4 righe sulla stessa utenza, descrizione dalla linea;
- importi di riga **senza IVA** (`PrezzoTotale` + `AliquotaIVA`), le nostre righe sono IVA inclusa: moltiplicare riga per riga può scostarsi di qualche centesimo dal totale documento (la scheda mostra la differenza). Valutare imponibile e aliquota sulla riga quando si fa l'import;
- split payment (`EsigibilitaIVA` = S): il fornitore incassa l'imponibile (`ImportoPagamento`), il Comune versa l'IVA all'Erario: il costo per l'ente resta IVA inclusa (conferma della scelta);
- abbinamenti che funzionano già sul DB locale: P.IVA del cedente → soggetto terzo; `CodiceCIG` → contratto (`cig_contract`); le ultime 7 cifre di `CodiceCommessaConvenzione` = numero ordine ODA (`consip_order`), utile come controllo; POD → utenza (`utility_id`);
- consumo (kWh) e matricola del contatore solo nel testo di `Causale`: serve un parser per fornitore, non c'è un campo strutturato;
- l'impegno (contratto + capitolo dell'utenza + esercizio) può non esistere ancora: l'import deve crearlo o segnalarlo, mai inventare il capitolo;
- il PDF della fattura è allegato in base64 (quasi tutto il peso del file): da decidere se conservarlo collegato alla fattura.
- **consumo della riga → storico consumi dell'utenza** (decisione 2026-10-16, da confermare con l'import definitivo): oggi `invoice_lines.consumption` è solo informativo, nessun calcolo lo legge. Orientamento: riga con utenza, periodo e consumo = rilevazione `INVOICE` nel tab Consumi collegata alla riga (migration del collegamento; segue modifica ed eliminazione della riga; se un periodo è già coperto da un'altra rilevazione non duplica e segnala).

Gotcha per l'import FatturaPA di ACA (acqua, verificato su due XML il 2026-10-19):

- `DatiGenerali/DatiContratto/IdDocumento` = Codice Servizio = codice utenza (`utility_id`, 6-9 cifre): abbinamento diretto, esatto, senza dati da inserire prima. `CodiceCommessaConvenzione` cambia per fattura e non identifica l'utenza; niente `AltriDatiGestionali`;
- il consumo è strutturato nell'XML (`DettaglioLinee` in Mc con `DataInizioPeriodo`/`DataFinePeriodo`);
- contatore (= `meter_number`, utile come controllo), Codice Anagrafico (= `utility_code`) e letture con data e tipo («Stimata» o reale) sono solo nel PDF allegato (`Allegati/Attachment`, base64): servirà un parser del testo del PDF (`pdftotext -layout`). Le letture stimate sono la voce 23.

Import dalla PEC dello SDI, parte 1 (v1.35.0, spec `docs/superpowers/specs/2026-10-19-import-fatture-pec-design.md`): lettura IMAP in sola lettura ogni 15 minuti, registro dei file SDI (`sdi_messages`, solo metadati, XML e PDF riletti al momento), collegamento delle fatture già presenti per fornitore + numero + data, stato SDI (`invoices.sdi_status`; rifiutate fuori dalla spesa con `NOT_REJECTED_SQL`), «Vedi XML/PDF», pannello e interruttore in Backup e manutenzione, segnalazioni. Prima lettura sul DB locale (2026-10-19): 3.772 messaggi, 502 fatture collegate, 156 in attesa, 1.345 esiti e notifiche. Con l'import la produzione diventa autonoma per le fatture (l'export dal locale serviva solo per lo storico). Parte 2 (v1.36.0, piano `docs/superpowers/plans/2026-10-19-import-fatture-pec-parte2.md`): pattern per fornitore e struttura (`invoice_patterns`, struttura = hash dei percorsi XML) creati dall'editor in Impostazioni → Import fatture (form a sinistra con campi ordinati per plausibilità, XML a destra, PDF a video, fatture simili sfogliabili, anteprima senza scritture); con un pattern l'import crea la fattura o arricchisce quella presente tenendo l'id (salvo `import_locked`, modificata a mano), sostituisce le righe e collega i consumi alle righe (`invoice_lines.consumption_id_fk`, periodi già coperti segnalati); differenze con anagrafiche e contratti in `invoice_import_issues` (segnalazioni per tipo), mai modifiche alle anagrafiche; strutture ignorabili; lotti solo segnalati. v1.37.0: consumo e matricola dalla `Causale` (regola `textAfter`, Causale spezzata unita, tratto del POD della riga; A2A 480 su 481 Causali lette sul DB locale), matricola dell'utenza completata se vuota e bloccante se diversa (`METER_MISMATCH`, rielaborazione automatica quando l'anagrafica coincide; sul DB locale 2026-10-19: 114 vuote, 30 uguali, 31 diverse, molte della serie `0000000000002850xx`, probabile sostituzione massiva dei contatori), fatture senza pattern per fornitore (non più per struttura esatta), segno delle note di credito deciso sul documento (Hera le scrive già negative), imponibile somma dei `DatiRiepilogo`, file SDI dei trasmittenti esteri (`SM…`, `NL…`) prima scartati. v1.38.0: testo del PDF allegato come fonte delle regole «parola» (pdfjs-dist, nessun OCR: i PDF di ACA, Dolomiti, AGSM e Hera hanno testo selezionabile), nuove regole «numero prima della parola» e «a partire da», campo «Consumo stimato» (parola presente, es. ACA «Stimata», o «di cui stimati» > 0 di Dolomiti/AGSM) che segna la rilevazione come stimata; provato sul DB locale 2026-10-20: ACA 594 mc + contatore, AGSM consumo + matricola, Dolomiti consumo, Hera «Sintesi consumi fatturati» → kWh. Dolomiti: matricola nel PDF non individuata con certezza (dopo «LETTURE contatore:» c'è un numero da verificare). Restano: conguagli/note di credito su periodi già fatturati, Mc ACA ripetuti su più righe e utenze senza POD (da verificare sui dati reali dopo la mappatura). Da decidere dopo v1.36.0:

- **contratti a corpo** (es. pubblica illuminazione Engie, Servizio Luce 3 rinegoziato D.Lgs. 115/2008, 2024–2033): fattura mensile posticipata del canone annuo (servizio «P0» comprensivo di energia e manutenzione, più quota lavori, revisione trimestrale con indici energia/ISTAT), senza dati per utenza: le bollette dei POD le paga l'affidatario. Nessun pattern possibile per utenza; serve un modo per importarle sul contratto e sull'impegno senza righe per utenza (spesa per capitolo sì, per utenza/immobile no) o per ignorarle. Stessa strada per i fornitori di telefonia/connettività come Tiscali (14 fatture TD01 in attesa al 2026-10-20): XML senza codice utenza e nessun PDF allegato, quindi abbinamento per contratto e non per utenza;
- coda delle rielaborazioni in memoria, svuotata solo dal giro del motore: un secondo salvataggio durante una rielaborazione aspetta il giro successivo, e con il motore spento `reprocess()` scrive comunque (review finale, minore).

Import dal registro della contabilità (2026-10-16, script una tantum fuori dal repo, solo DB locale): «Esportazione» del gestionale contabile (registro fatture passive 2025–2026, con CIG, protocollo e nelle note A2A periodo/POD/kWh) abbinata per numero fattura ai «Flussi» (POD/PDR, capitolo). Importate 4.676 fatture (A2A, Dolomiti, HERA, AGSM, ACA mancanti), contratto dal CIG, 155 consumi `INVOICE` dove il periodo mancava, PDR portati a 14 cifre, totali e righe ACA allineati al registro. Senza utenza: AGSM (bollette massive senza PDR), ACA, HERA 2025 (servono gli XML; richiesta a Tinn di download massivo/web service). Incongruenze girate ai colleghi (capitoli, salvaguardia HERA senza contratto, 18 CIG senza contratto, utenze doppie).

Rifiniture rimandate dalla revisione finale di v1.10.0, non bloccanti:

- id di utenza inesistente su una riga, o `null` su capitolo/esercizio in PATCH di un impegno: 500 invece di 400 (la UI non li invia);
- "costi del mese" in dashboard calcolati con l'ora del container (UTC): nelle prime ore del giorno 1 mostra ancora il mese prima;
- un impegno usato solo da fatture eliminate non si può eliminare (il conteggio include le fatture cancellate);
- anomalia "Utenze con capitolo non impegnato sul contratto": usa i contratti non chiusi, mentre la colonna contratti mostra quelli correnti (scadenza);
- scheda utenza: i capitoli impegnati non si azzerano se l'utenza non ha più contratti aperti;
- manca un test di rollback della transazione delle righe fattura.

## 7. Contratti di servizio e manutenzione

Fonte: `W:\PATRIMONIO\2_ UTENZE\2_UFFICIO ASSOCIATO GESTIONE INTEGRATA ENERGIA\adempimenti servizi\costo storico\Attività di competenza e costo storico .xlsx`: per ambito (impianti elettrici, termici, idrosanitari, ascensori, fontane, semafori, illuminazione pubblica, sollevamenti, videosorveglianza) ditta, costo 2022–2024, scadenza, determina. Da collegare a impianti (voce 3) e immobili.

Decisione utente (2026-10-03): i gestori manutenzione (voce 18) si sostituiscono con i contratti di manutenzione. La manutenzione può essere a carico del Comune (in proprio), del locatore o del conduttore (dal contratto immobiliare), oppure di una ditta esterna con contratto di manutenzione. Stesso schema di "A carico di" della voce 12: dato reale = contratto, stato calcolato.

## 8. Permessi di scrittura granulari

Oggi i ruoli sono tre (Admin, Operatore, Lettore) e chi scrive scrive su tutto. Con il perimetro allargato (contratti immobiliari, impianti, inventario) serve poter dare la scrittura per area: per esempio un ufficio che gestisce solo i contratti immobiliari, un altro solo utenze e impianti. Da approfondire: modello (permessi per modulo o per gruppi), impatto su guard backend e direttiva `appHasRole` frontend, migrazione dei ruoli esistenti. Il codice fiscale delle controparti è già oscurato per il Lettore (v1.7.0).

## 9. Soggetti terzi (controparti + fornitori)

Fatto in v1.8.0: spec `docs/superpowers/specs/2026-10-02-soggetti-terzi-design.md`. Il testo più sotto è il censimento di partenza.

**Pulizia dati (DB locale, 2026-10-02)**: report per categoria generato in sola lettura (225 soggetti attivi dopo la migration). Fatto: soft delete dei 111 soggetti senza alcun collegamento (fontane, semafori, contatori, note di lavoro, `ACA_TERZI`, `comune`…), restano 114 attivi. Da fare, una lista alla volta con conferma:

- ~~non-soggetti con contratto~~ (fatto 2026-10-02): 13 soggetti fittizi ("SPRAR", "mobilità elettrica", parchi, "CANILE COMUNALE", "LOCALI EX FEA"…) eliminati, testo nelle note dei contratti ("Controparte indicata nell'import: «…»"); i contratti restati senza parte sono nell'anomalia "senza controparte", da completare. Il parco gestito dall'Azienda Speciale ora ha lei come parte. Rinominati i soggetti nascosti nella descrizione (Delfino Pescara 1936, Polisportiva SSD Roma Marconi, Egenia, Questura di Pescara) e completato il locatore dell'autoparco di via Danubio (società, con P.IVA, da offerta MePA e determina di aggiudicazione 2023). "Centro sociale anziani" non è un soggetto: il contratto di via Marrone era un doppione della locazione passiva dal condominio (unito), quello di via Vittorio Emanuele II un uso diretto del Comune (eliminato). Ex autoparco di via Meno segnato dismesso;
- ~~tipo e nominativi~~ (fatto 2026-10-02): 38 persone fisiche convertite (cognome/nome separati), 4 righe con due persone divise in due soggetti sullo stesso contratto; completati dai documenti in `W:` i soggetti 1023 (preliminare di locazione 2020, con CF), 1230 (tre persone, via Napoli 7), 1266 (impresa individuale; CF/P.IVA illeggibili nella scansione). Restano giuridiche le ditte individuali (La Playa, Mercato 25, Falù, Falg Sistem), F.lli Filippone Mezzopreti, Immobiliare Pianella. **Ancora da risolvere**: i soggetti 1233 e 1242, locatori SPRAR via Danubio 81 con soli cognomi, nessun contratto trovato in `W:`. Le persone fisiche non hanno CF: il Salva della loro scheda resta bloccato finché non si inserisce;
- ~~doppioni~~ (fatto 2026-10-02): unite le due Vodafone (Vodafone Italia, ex Omnitel), i Carabinieri (con il comodato importato dal vecchio modulo Concessioni unito nella locazione dello stesso immobile) e le due Vincenziane (Gruppi di Volontariato Vincenziano: "Dame della Carità" è il nome storico; via Adige assegnata con delibera GC 19/2017 per la Casa della Mamma e del Bambino). "AB CASE" è un locatore SPRAR vero, resta. Restano 103 soggetti attivi;
- da verificare nel registro contratti (emerso dalla pulizia): campo sportivo via Foscolo con due locazioni Vodafone (2441 dal 2000 senza scadenza, 2440 2005–2023, probabile rinnovo); diverse locazioni attive "in corso" con scadenza passata (2018–2023); immobile confiscato 2260 registrato in via Adige 12, i documenti dicono via Adige 14;
- ~~fornitori~~ (fatto 2026-10-02): P.IVA, CF e sede da documenti in `W:` per ENEIDE, Engie Servizi (incorpora Conversion&Lighting dal 2024), AGSM AIM Energia, Dolomiti Energia; CF di Estra ed Enel Energia riportati a 11 cifre; `TERZI` eliminato con le convenzioni CONSIP 55 e 61 (usate solo da contratti già eliminati). **Resta**: Open Fiber senza P.IVA (nessun documento in `W:`), da inserire a mano. Restano 102 soggetti attivi.

**Portare in produzione**: la migration controlla prima di ogni DDL P.IVA/CF duplicati, CF oltre 16 caratteri e riferimenti orfani e si ferma con l'elenco (le DDL MySQL fanno commit implicito: un errore a metà lascerebbe lo schema da sistemare a mano). Le FK verso `suppliers`/`utilizer` si leggono da `information_schema` perché `InitialSchema` ne crea alcune (CONSIP, fatture, utenze, contratti immobiliari) che il DB locale non ha; idem l'indice UNIQUE `REL_4865…` su `consip_agreement.supplier_id` (vecchio OneToOne), che la migration elimina. Prima del rilascio: backup, poi verificare i log di avvio.

Rifiniture aperte (dalla revisione finale, rimandate):

- salvataggio parziale del contratto immobiliare se `party_ids` contiene una parte non valida (`super.update` prima di `resolveParties`);
- la ricerca `q` dei soggetti cerca anche nel CF: un Lettore può dedurre per tentativi un CF oscurato;
- picker del fornitore (contratti, CONSIP) con tutti i soggetti giuridici finché la pulizia non è finita;
- eliminazione di un soggetto collegato senza avviso (sparisce da fatture e contratti);
- `down()` della migration fragile se due fornitori hanno la stessa ragione sociale (`suppliers.company_name` UNIQUE);
- filtro utenze per parte: la sottoquery non esclude gli immobili eliminati.

Gotcha emersi:

- ~~**Ripristino dalla UI non fa nulla in tutta l'app**~~ (fatto 2026-10-19: `AbstractService.restore` manda il body senza `instanceToPlain`; `deleted` ammesso anche nel PATCH dei contratti di fornitura, contratto immobiliare cancellato modificabile solo per ripristinarlo): `AbstractComponent.onRestore` manda `deleted:false`, ma `AbstractEntity` lo esclude in serializzazione (`@Exclude({toPlainOnly})`) e il PATCH parte vuoto. Preesistente.
- ~~**`updated_by` esposto con `otp`/`otp_expiry`**~~ (già risolto: `select: false` su `otp`/`otp_expiry`) di `SystemUser` (nessun `select:false`/`@Exclude`) in tutti gli endpoint che lo joinano: rischio sul reset password, da sistemare a parte. Preesistente.
- Un `down()` che altera dati (es. suffisso ` #id` per rendere unica la ragione sociale) viene ricopiato dal successivo `up()`: testare sempre il ciclo up → down → up confrontando i dati, non solo i conteggi.
- Dopo la rimozione di `backend/tools` l'output di `tsc` in dev è passato da `dist/src/` a `dist/`: la build incrementale ha lasciato un `dist` misto e la migration nuova non partiva all'avvio. Rimedio: `rm -rf dist *.tsbuildinfo` + restart (procedura già in CLAUDE.md). La produzione non ne risente (l'immagine copia solo `src/`).

Proposta dell'utente: riunire controparti (`utilizer`) e fornitori (`suppliers`) in un'unica anagrafica **Soggetti terzi**, persona fisica o giuridica.

- `utilizer` (212 attive su 314) è un minestrone: nel campo `name` convivono soggetti veri ("SIRIO S.r.l.", persone fisiche), luoghi e impianti ("SEMAFORO INC. VIA CHIARINI…", "FONTANA IN AREA VERDE RECINTATA", "cabina enel su area comunale"), note di lavoro ("NO recenti fatture corrispondenti - verificare stato utenza…") e usi ("manifestazioni estive"). Campi: `name`, `description`, `tax_code`, `contacts` (testo libero).
- `suppliers` (13): `supplier_id` (sigla inserita a mano, es. "ACA", "ACA_TERZI": è l'"id inserito dall'utente" segnalato), P.IVA, CF, ragione sociale, indirizzo, città, CAP, email, PEC. Usato da contratti di fornitura e convenzioni CONSIP.

Schema indicativo: tipo (fisica/giuridica), denominazione o cognome+nome, CF, P.IVA (solo giuridica), indirizzo, contatti, note; ruoli (fornitore / controparte) derivati dai collegamenti, non da un flag; `supplier_id` diventa una "sigla" facoltativa. Da decidere prima: cosa è una controparte, dove vanno i valori che non sono soggetti (impianti/immobili, note), campi minimi. Poi censimento delle righe, migrazione con conferma dell'utente sui casi dubbi, migration che preservi gli id referenziati. La scheda Fornitori si rifà come scheda Soggetto terzo (voce 14).

## 10. Tipologie contrattuali ARERA (al posto delle finalità d'uso)

Fatto in v1.8.0: spec `docs/superpowers/specs/2026-10-02-tipologie-arera-design.md`. Disalimentabilità diventata sì/no/non noto. Per il gas, oltre alla tipologia di cliente TIVG, la **categoria d'uso** C1–C5/T1–T2 (riscaldamento, cottura e acqua calda, uso tecnologico…: è quella del campo Access "tipologia uso contatore"), con anomalia "Utenze gas attive senza categoria d'uso". **Valorizzazione** sul DB locale, una lista alla volta con conferma. Fatto (2026-10-03): 230 valori da Access (luce 197: BT altri usi 119, BT illuminazione pubblica 77, MT altri usi 1; gas 28 come categoria d'uso: C3 20, C2 6, T2 1, C1 1; acqua 5 domestico residente); restano 9 utenze acqua con descrizioni del servizio o casette, da decidere con le bollette ACA. Da fare: proposte per gruppi sulle altre. Partenza: 239 valori dal campo Access "tipologia uso contatore" (i 28 del gas vanno nella categoria d'uso) (`UTENZE.accdb`, abbinati per `utility_id`), poi proposte per gruppi (impianti IP/colonnine, tensione, acqua non disalimentabile, fontane e casette, tipologia nelle bollette ACA); il resto resta nell'anomalia "Utenze attive senza tipologia ARERA". Il testo più sotto è il censimento di partenza.

`purpose` (21 voci attive) è spazzatura: valori di test ("ACME", "ACME100", "LoremIpsum"), quasi-duplicati, descrizioni di impianto, un `use_type` GENERIC/SPECIFIC inutile; è legata al tipo utenza (`utility_type_purpose`), non all'utenza. Serve solo a indicare la tipologia contrattuale, che è definita da ARERA: diventa un **enum fisso per tipo utenza**, assegnato all'utenza.

- Acqua (TICSI, delibera 665/2017): uso domestico (residente / non residente / condominiale), industriale, artigianale e commerciale, agricolo e zootecnico, pubblico non disalimentabile, pubblico disalimentabile, altri usi.
- Gas (TIVG art. 2.3): domestico, condominio uso domestico, attività di servizio pubblico, usi diversi.
- Luce (TIT, da verificare sul testo vigente): BT usi domestici, BT illuminazione pubblica, BT altri usi, MT illuminazione pubblica, MT altri usi.
- Internet: nessuna tipologia.

"Pubblico non disalimentabile" coincide con il campo testo `disconnection_ability`: decidere se lo sostituisce o lo affianca. Passi: corrispondenza vecchia finalità → tipologia con conferma sui casi dubbi, colonna enum su `utilities`, rimozione di `purpose`, `utility_type_purpose` e della pagina Finalità d'uso.

## 11. Aggregati utenze (da eliminare)

Fatto in v1.8.1: spec `docs/superpowers/specs/2026-10-03-eliminazione-aggregati-utenze-design.md`. Aggregati rimossi (tabella, colonna, pagina); nell'elenco utenze i filtri "Funzione immobile" e "Tipo impianto" sugli oggetti collegati. Dati sul DB locale (2026-10-03): funzione immobile assegnata a 118 immobili partendo dal vecchio aggregato immobili; ne restano 7 senza funzione (casi dubbi lasciati vuoti); le 10 utenze SPRAR fuori dal capitolo 15048 hanno la nota "Ex aggregato Access: SPRAR" e vanno girate alla ragioneria per il capitolo. Il testo sotto è il censimento di partenza.

22 categorie libere ereditate da Access, assegnate a 632 utenze su ~664, che duplicano informazioni ora presenti altrove: cosa alimenta (scuole 106, fontane/casette 59, semafori 13, pompe 16, sport 29, colonnine 10 → classificazione immobile e tipi d'impianto), stato ("contatori non individuati / non attivi" 48 → fornitura attiva, contatore rimosso), finanziamento ("SPRAR" 38 → capitolo di spesa), residui generici ("punto presa diversi usi" 68, "appartamenti, garage…" 16). Usi nel codice: `aggregator_id_fk` (DTO utenza), filtro e colonna tabella utenze, select nella scheda utenza, pagina Aggregati, importatori. Passi: verificare che ogni informazione sia ricavabile altrove (es. utenze "fontane" collegate al loro impianto), trasferire ciò che manca, poi rimuovere tutto con una migration; decidere con cosa sostituire il filtro per categoria.

## 12. Costi a carico calcolato


Aggiornamento v1.33.0 (voce 22): lo stato «A carico di» non si calcola più dai soli contratti e da una voltura sull'utenza, ma dallo storico dei cambiamenti dell'utenza (attivazioni, cessazioni, volture, reintestazioni) e dalle decisioni per utenza sul contratto immobiliare. Stati: Comune, Da decidere, Da volturare, Volturata, Da reintestare. Il campo «Voltura» (Come da contratto / Da volturare / Non da volturare) e «Volturata a/il» sono stati rimossi.

Fatto in v1.8.1: spec `docs/superpowers/specs/2026-10-03-costi-a-carico-calcolato-design.md`. Al posto della lista libera: sull'utenza "Volturata a/il" (soggetto terzo, data facoltativa), e uno stato calcolato dai contratti immobiliari attivi concessi dal Comune: Comune, Da volturare (contratto con "Utenze da volturare" ma voltura non fatta: paga il Comune), Volturata, Da riprendere (volturata a chi non ha più un contratto attivo). Anomalie "Utenze da volturare" e "Utenze volturate da riprendere" (solo forniture attive); tab Utenze nella scheda del contratto immobiliare; tab Controparti della scheda utenza rimosso. Dati: nessuna voltura registrata sul pregresso (le utenze "concessionario" con contratto erano tutte cessate; le 25 "concessionario" attive sono linee Open Fiber, convenzione gratuita, restano Comune). Restano da verificare le 8 utenze attive "Da volturare" (Azienda Speciale, Polisportiva palaroma). Il testo sotto è il censimento di partenza.

`costs_borne_by` (7 valori: "comune" 471, "COMUNE C/O ENGIE" 129, "concessionario" 48, "azienda speciale" 7, "GUARDIA COSTIERA" 6, "asl" 2, un nominativo con "Il Comune rimborsa" 1) diventa un valore **calcolato**: paga il Comune, oppure il soggetto terzo se l'utenza è collegata a un immobile con contratto immobiliare attivo che gli assegna le utenze. Impianti tutti del Comune (da confermare): utenza solo su impianti = Comune. "C/O ENGIE" è un'informazione del contratto di fornitura (gestione calore); il caso "il Comune rimborsa" richiede una decisione (terzo stato o nota). Candidato flag: `utilities_to_be_taken_over` ("Utenze da volturare") del contratto immobiliare. Prima di migrare: mostrare le incoerenze (utenze "comune" su immobili con contratto attivo e viceversa).

Di conseguenza sparisce il tab **Controparti** della scheda utenza (finalità → voce 10; controparti = stessa informazione del pagatore): al suo posto un riquadro "A carico di" nel Riepilogo con badge e link al contratto immobiliare che lo determina.

## 13. Schede entità: rifiniture

Dalla revisione finale di v1.7.1 (schede con Riepilogo e tab), non bloccanti:

- ~~immobile → tab Impianti: ripristinare la colonna "Posizione"~~ (fatto in v1.11.2);
- ~~immobile → Riepilogo: anteprima Utenze come conteggio per tipo, non elenco~~ (fatto in v1.11.2);
- ~~liste del padre non aggiornate dopo il salvataggio di una scheda figlia (contratto immobiliare `openAsset`/`openGrant`, tabella utenze `navigateToAsset`, colonna Utenze del tab Impianti dell'immobile)~~ (fatto in v1.11.2);
- ~~errori di salvataggio via `EntityNavigatorService` solo in console: mostrare un toast~~ (fatto in v1.8.0);
- ~~contratto con decorrenza futura: badge "In corso" vs barra "Non ancora iniziato"~~ (fatto in v1.11.2);
- ~~titolo scheda impianto che non segue il form~~ (fatto in v1.11.2);
- ~~permesso di modifica dell'impianto da `readOnly` del navigatore, altre schede da `isEditorRole`: unificare~~ (fatto in v1.11.2);
- ~~`todayIso`/`toIsoDate` importati da `pages/` dentro `core/`: spostarli~~ (fatto in v1.11.2);
- ~~riallineamento solo sul figlio diretto: con catene di 2+ livelli il Salva della scheda in fondo può ripristinare collegamenti cambiati più in alto~~ (fatto in v1.11.2: utenza e impianto rileggono dal server tutti i legami utenza ↔ impianto alla chiusura di qualsiasi scheda figlia, anche annullata; provato utenza → immobile → impianto);
- verifica E2E delle ultime correzioni (gruppi dati per tipo dell'impianto, rinnovo del contratto immobiliare, mappa in sola lettura per il Lettore), fatte con sola compilazione e CI: ancora da fare.

Dalla revisione finale di v1.8.1 (aggregati e volture), non bloccanti:

- ~~date dei contratti di fornitura che avanzano di un giorno a ogni Salva~~ (confermato e corretto 2026-10-05: lettura come giorno locale in `contract-edit-dialog`). Stessa verifica su fatture e convenzioni CONSIP, che hanno il problema opposto: il backend tiene i primi 10 caratteri di `toISOString()`, e una data scelta dal datepicker veniva salvata il giorno prima; anche i filtri per intervallo spostavano gli estremi di un giorno. Convenzione unica: il frontend invia il giorno locale `AAAA-MM-GG` (`@DateOnly()` in `core/helpers/date.helper.ts`), il backend lo tiene così com'è (`@DateOnly()` nei DTO, `DateHelper.dateOnly` nei filtri; `NormalizeDate` eliminato). Nessun contratto locale risulta già spostato (date coerenti, modifiche solo da import); per le fatture non è verificabile (audit log senza modifiche di data), le scadenze CONSIP sono vuote;
- ~~FK `FK_utilities_transferred_to` (migration `AddUtilityTransfer`) senza `foreignKeyConstraintName` nella `@JoinColumn` di `transferredTo`: `migration:generate` la proporrà come drift (drop + add)~~ (fatto in v1.11.2);
- ~~filtro utenze `grant_id` (tab Utenze del contratto immobiliare) non esclude gli immobili cancellati~~ (fatto in v1.11.2);
- ~~"Segna volturata oggi" resta visibile dopo il clic fino al Salva~~ (fatto in v1.11.2);
- ~~tab Utenze del contratto immobiliare: le utenze cessate risultano "Da volturare" (la dashboard conta solo le attive)~~ (fatto in v1.11.2);
- ~~creazione di un'utenza dal form non provata in E2E dopo la rimozione di "Costi a carico"~~ (provata in v1.11.2 dalla scheda impianto).

Dal confronto `Utility` backend/frontend dopo v1.9.1 (2026-10-05; campi allineati, nessun residuo dei campi eliminati), non bloccanti:

- ~~`remainingDays` in `frontend/src/app/pages/utilities/entity/utility.entity.ts` dichiarato e mai usato: toglierlo~~ (fatto in v1.11.2);
- ~~`IUtility` (`utility.interface.ts`) più povero della classe `Utility` e usato solo da lei~~ (eliminata in v1.11.2, restano `CostInfo`/`MaintenanceInfo`).

Dalla revisione finale di v1.11.1 (creazione al volo dalle schede), non bloccanti:

- ~~contratto di fornitura: se la convenzione CONSIP creata dal "+" ha un fornitore creato a sua volta dentro la convenzione (o una persona fuori dall'elenco fornitori), il contratto prende quel fornitore ma la select mostra ancora l'etichetta del precedente finché non si ricarica; lo stesso, per un istante, in ogni `setValue` prima del ricaricamento delle opzioni. Ricaricare i fornitori anche dopo la convenzione, o svuotare l'etichetta se l'id non è tra le opzioni~~ (fatto in v1.11.2: fornitori ricaricati anche dopo la convenzione);
- ~~`FilterableSelect`: digitare testo libero azzera già il valore (`userInteracted`), quindi dopo "Crea «…»" e Annulla il campo resta vuoto, non "com'era"; il commento nel codice dice il contrario. Correggere il commento o salvare e ripristinare il valore~~ (fatto in v1.11.2: commento corretto);
- ~~`EntityNavigatorService.createAssetFunction`: se il PATCH della tipologia fallisce, la funzione resta creata ma orfana (toast d'errore, nessuna selezione); se la tipologia non si trova nell'elenco, il PATCH manda `function_ids` con la sola funzione nuova e toglierebbe le altre ammesse non usate. Uscire senza PATCH se la tipologia manca~~ (fatto in v1.11.2: niente PATCH se la tipologia non c'è; resta il caso del PATCH fallito);
- ~~dialog impianto: `dialogRef` ancora tipizzato `boolean` ma chiude con `Plant | null` (anche `plants.component.ts`); funziona perché i chiamanti guardano solo la truthiness, allineare i tipi~~ (fatto in v1.11.2: tipi allineati);
- ~~dialog impegno: il capitolo creato dal "+" finisce in fondo a `data.chapterOptions` (array del contratto, non riordinato): al prossimo impegno compare in coda~~ (fatto in v1.11.2: elenco riordinato);
- ~~soggetto creato con "Crea «testo»": il testo va in `company_name`; se si passa a persona fisica il campo nascosto resta valorizzato e viene inviato. Svuotarlo al cambio tipo~~ (fatto in v1.11.2: il Salva non invia i campi del tipo non scelto);
- ~~`?selectedId` non apre la scheda su Soggetti terzi (E2E: aprire dalla riga)~~ (fatto in v1.11.2);
Emerse in v1.12.0–v1.14.0 (2026-10-06), non bloccanti:

- ~~elenco Fatture: `?selectedId` non apre la scheda (`initFromRoute` senza callback di apertura)~~ (fatto 2026-10-19);
- elenco Capitoli: verificare se i filtri da query param (es. `?utility_type_id=36`) vengono applicati (in v1.12.0 no; dalla v1.14.0 l'elenco usa `initFromRoute`);
- scheda capitolo aperta dal navigatore (`GET /budget-chapters/:id`): `findOne` non filtra i tipi utenza cancellati come fa `findAll`; un tipo eliminato resterebbe tra i selezionati;
- collegamenti al capitolo dalle altre schede (campo capitolo dell'utenza, riga fattura, impegni del contratto): oggi la scheda capitolo si apre solo da elenco, Log modifiche e dashboard.

- ~~non provati in E2E fino al salvataggio: nuova utenza dall'impianto, nuova fattura dall'utenza~~ (provati in v1.11.2: il backend ricava il fornitore dal contratto; la nuova utenza da contratto immobiliare e impianto partiva senza immobili/impianti, corretto).

## 14. Schede di fornitori, capitoli, fatture

Fatto in v1.14.0: scheda capitolo (Riepilogo con l'esercizio in corso, Utenze, Impegni, Fatture, Esercizi, Storico), spec `docs/superpowers/specs/2026-10-06-scheda-capitolo-assestato-design.md`. Restano i collegamenti al capitolo dalle altre schede (utenza, riga fattura, impegni del contratto).

Stesso modello delle schede di v1.7.1: Fornitori fatto con la voce 9 (scheda Soggetto terzo); Capitoli di spesa (51, 105 righe di spesa storica) → Riepilogo + tab Utenze, Spesa storica, Fatture; Fatture (185) → Riepilogo + collegamenti navigabili, in vista del nuovo modello per l'import massivo (voce 6).

## 15. UI e identità

- ~~**Elenchi uniformi** e **filtri coerenti**~~ (fatto in v1.11.0, con segnalazioni per elenco e filtri avanzati a sezioni; spec `docs/superpowers/specs/2026-10-05-elenchi-uniformi-design.md`): filtri dichiarati per pagina, max 3 in linea, "Filtri avanzati" generico, chip dei filtri attivi, righe 25/50/100 ricordate, toolbar uguale. Resta: Impianti con tabella propria (stessa barra e paginatore); filtro "Stato utenza" del vecchio dialog mai funzionante, non riportato.
- ~~**Dark mode automatico**~~ (fatto in v1.17.0, spec `docs/superpowers/specs/2026-10-08-dark-mode-design.md`): segue il sistema, selettore Chiaro / Scuro / Sistema nella sidebar, token `light-dark()`, tessere della mappa chiare. Tolte anche le regole morte di PrimeNG da `styles.scss`.
- **Sidebar**: gruppi, voci, icone, voce attiva, versione compressa.
- **Nuovo nome**: "UtenzePA" non rappresenta più il patrimonio. Candidati (convenzione team: suffisso "PA"): **PatrimonioPA** (consigliato; rischio confusione con la rilevazione MEF "Patrimonio della PA"), **BeniComuniPA** (più distintivo), ImmobiliPA (troppo stretto). Cercare omonimi su Developers Italia e GitHub. Impatti: `publiccode.yml`, immagini GHCR e `release.yml`, `docker-compose*.yml` (`name: utenzepa`, nomi container usati in CLAUDE.md), branding, README, repo GitHub, nomi file dei backup. Decidere il nome prima di toccare l'UI.

## 16. Dashboard e mappa

Per ultime, quando dati e UI sono a posto. **Mappa**: non si tocca finché non ci sono i complessi (voce 4) e i dati catastali (voce 2). **Dashboard**: oggi card indipendenti con stili propri (anomalie, contratti immobiliari, verifiche impianti…); ripensare indicatori per area (patrimonio, utenze, contratti, spesa), anomalie come lista di cose da fare con link alla scheda, coerenza con badge e colori delle schede, dark mode.

Dalla v1.14.0 il totale del riquadro anomalie somma tutte le voci (prima una somma a mano che dimenticava quelle aggiunte via via, es. fatture su utenze cessate, utenze senza capitolo): il numero in dashboard è salito, da dire agli utenti.

## 17. Impegni di spesa (contratto ↔ capitolo)

**v1.47.0** (spec `docs/superpowers/specs/2026-10-23-impegni-convenzioni-design.md`): impegno = numero della ragioneria (anno/num/sub, facoltativo per i preimpegni), capitolo, esercizio di competenza, importo, fornitore e 0..N contratti (`budget_commitment_contracts`); più impegni ammessi sullo stesso contratto, capitolo ed esercizio. Le righe di fattura automatiche consumano gli impegni in ordine di numero (riga intera, competenza dal periodo della riga), quelle scelte a mano restano sull'impegno scelto (`invoice_lines.commitment_auto`); ricalcolo a ogni salvataggio di fattura o impegno e dopo l'import PEC. Elenco e scheda impegno (Dati, Contratti, Fatture con speso progressivo, Documenti), scheda convenzione CONSIP (Dati, Contratti, Impegni, Documenti), note sui capitoli. Fuori scope: condominiali, residui prima del 2024, disponibilità della contabilità, previsioni (voce 24). Da fare dopo il rilascio: import one-off di impegni e capitoli 2026 dai CSV della contabilità sul DB locale ripristinato dalla produzione.

Fatto in v1.10.0 con la voce 6: impegno = contratto di fornitura + capitolo + esercizio, numero e importo facoltativi; tab "Impegni e capitoli" nella scheda contratto (riepilogo calcolato per capitolo: utenze, impegnato, speso); nella scheda utenza i capitoli impegnati sui contratti aperti compaiono in cima al select (nessun blocco), con anomalia per i contratti che hanno impegni. Sul DB locale 12 impegni ACA (6 capitoli × 2025–2026) senza numero né importo: da completare con la ragioneria. Il testo sotto è il censimento di partenza.

Oggi il capitolo sta solo sull'utenza (`utilities.budget_chapter_code_fk`); il contratto di fornitura non ne ha. Non si può spostare sul contratto e derivarlo: lo stesso contratto copre utenze su capitoli diversi (al 2026-10-03, utenze attive: un contratto da 160 utenze su 15 capitoli, uno da 105 su 7, uno da 36 su 13). Il capitolo dipende da cosa serve l'utenza (scuola, uffici, SPRAR, illuminazione), non dal fornitore.

Nessuna entità "impegno" esiste nel codice. Le più vicine: `budget_chapter_spending` (spesa storica per capitolo e anno, senza contratto), fatture N-N con i capitoli (senza importo per capitolo).

Decisione utente (2026-10-03): entrambe le cose.

1. **Impegno di spesa** come entità: contratto di fornitura, capitolo, esercizio, numero impegno (della ragioneria), importo impegnato, note. Il capitolo dell'utenza si sceglie tra quelli impegnati sui suoi contratti (il dato resta sull'utenza, il contratto fa da vincolo). In futuro la fattura si aggancia all'impegno invece che al capitolo nudo (voce 6), e la spesa per impegno si calcola dalle fatture.
2. **Riepilogo capitoli** nella scheda del contratto di fornitura: capitoli delle sue utenze, calcolato e mai salvato.

Da chiarire prima del design: se i dati degli impegni (numero, anno, importo) sono disponibili dalla ragioneria o dal gestionale contabile, o se per ora basta l'elenco contratto ↔ capitoli. Da fare insieme o subito dopo la voce 6 (fatture): toccano lo stesso modello della spesa. Problema dati collegato: 254 utenze senza capitolo (125 attive del contratto 10, tutte senza), 25 utenze Open Fiber sul capitolo fittizio "N/A".

**Gotcha, forniture gratuite (Open Fiber)** — risolto in v1.13.0: tipologia del contratto "A titolo gratuito" (select con Ordinario / Escluso da CIG), capitolo facoltativo sull'utenza con segnalazione "Utenze attive senza capitolo di spesa" (escluse quelle di un contratto gratuito in corso); sul DB locale contratto 615 gratuito, capitolo tolto dalle 26 utenze, capitolo 254 cancellato. Testo originale: il contratto di fornitura con Open Fiber (id 615, senza CIG, 25 utenze, linee in convenzione gratuita) non ha costi per il Comune, ma il capitolo è obbligatorio sull'utenza (`budget_chapter_code_fk` richiesto da DTO e scheda). Per salvarle è stato creato un capitolo fittizio: `budget_chapters` id 254, codice "N/A", articolo 0, "CONCESSIONE GRATUITA - NESSUN COSTO A CARICO DEL COMUNE", tipo fornitura `SPRAR_UTILITIES` (l'unico compatibile con ogni tipo di utenza nella regola capitolo ↔ tipo, non perché siano SPRAR); al 2026-10-05 lo usano 26 utenze. Conseguenze: il capitolo compare negli elenchi, nei filtri e nei riepiloghi di spesa come se fosse vero, e "tipo fornitura SPRAR" è falso. Da fare: flag "a titolo gratuito" sul contratto di fornitura (o sull'utenza) che rende il capitolo facoltativo e lo esclude da spesa, impegni e anomalie; poi togliere il capitolo fittizio dalle utenze e dal DB (sul DB locale, produzione via export). Non trattare "N/A" come capitolo reale nei report.

## 18. Pulizia entità e incongruenze del modello

Analisi dello schema e dei dati sul DB locale (2026-10-03), ragionando su come andrebbe modellato il dominio. Conteggi su righe non cancellate.

**Da eliminare (morte o duplicate):**

- tabella `fk_test`: vuota, nessuna entity, residuo di prove;
- `aca_keys`: 0 righe, nessuna UI; salverebbe username e password del portale ACA in chiaro per utenza. Eliminare;
- **aggregati immobili** (`asset_aggregators`, colonna `assets.asset_type_id`): duplicano la funzione dell'immobile (183 immobili su 190 hanno la funzione; 7 hanno solo l'aggregato). Usati ancora da icone mappa e filtri (~20 file frontend): passare a funzione/natura, poi rimuoverli come gli aggregati utenze (voce 11). Tocca la mappa (voce 16): solo sostituzione dell'icona, non ridisegno;
- **gestori manutenzione** (`maintenance_managers`, `utilities.maintenance_management_id_fk`, 638 utenze): lista libera ereditata come i vecchi costi a carico. Valori: "comune" 409, "conversion e lighting" 125, ACA 69, "concessionario" 16, e soggetti veri (Engie, società sportive, bike sharing, EGAM). È un soggetto terzo, e il rapporto è un contratto di servizio/manutenzione (voce 7). Decidere se basta un soggetto terzo sull'utenza (o sull'impianto) o se aspettare la voce 7;
- `invoice_budget_chapter`: 20 righe tutte orfane (fatture inesistenti, nessuna FK), nessuna fattura vera ha un capitolo. Collegamento da ripensare con le voci 6 e 17;
- `utility_types`: tabella di 4 righe che rispecchia l'enum `hard_type` (acqua, gas, luce, connettività). Bassa priorità: tocca molto codice per poco guadagno.

**Campi doppi o ambigui:**

- utenza: `supplier_address` (328) è in realtà l'indirizzo di fornitura e duplica quello dell'immobile; coordinate proprie (119) oltre a quelle di immobile e impianto;
- utenza: tre testi liberi (`notes` 523, `additional_notes` 107, `specifications` 81). Unificare o dare un significato a ciascuno;
- utenza: `security_deposit` a 0,00 per 554 utenze (default): "nessun deposito" e "non noto" sono indistinguibili;
- utenza: `utility_code` valorizzato per acqua (177/183) e connettività, quasi mai per gas e luce: verificare cosa rappresenta (codice cliente del fornitore?) e rinominarlo;
- capitolo: `supply_type` mescola tipi di fornitura e finanziamento (`SPRAR_UTILITIES`);
- immobile: `associated_building` valorizzato su tutti i 190 come testo libero ("Edificio con 6 alloggi…", "SPRAR", "Locali in affitto"): è un complesso in embrione (voce 4) mescolato a funzione e titolo di possesso;
- catasto in due posti: immobile (foglio/particella/subalterno/categoria/rendita, 58 con foglio) e contratto immobiliare (`cadastral_ref` testo, 59). Da risolvere con la voce 2;
- contratto di fornitura: `consip_order` (37) e `order_number` (1) per lo stesso concetto; date di fornitura valorizzate solo su 18 contratti su 42;
- contratto immobiliare: campi ereditati dalle concessioni poco usati (`usage_type` 6, `department` 22, `concession_act` 27 su 126); 62 contratti senza immobile (già in anomalia).

**Sane, nessun intervento:** soggetti terzi, impianti e tabelle per tipo, consumi, foto (polimorfiche per tipo e id), impostazioni, audit log, utenze per contratto (lo storico dei rinnovi Consip spiega le utenze con 5–7 contratti).

Decisione utente (2026-10-03): si parte da questa voce; i gestori manutenzione si sostituiscono con i contratti di manutenzione (voce 7, assorbita qui).

**Parte 1 fatta in v1.9.0** (spec `docs/superpowers/specs/2026-10-03-pulizia-entita-manutenzione-design.md`): eliminati `fk_test`, `aca_keys`, aggregati immobili (mappa e icone solo dalla funzione) e gestori manutenzione; FK su `invoice_budget_chapter` (aggiunte solo se mancano); "Manutenzione a carico di" calcolata dalle spunte "Manutenzione inclusa" (contratto di fornitura) e "Manutenzione a carico della controparte" (contratto immobiliare): Fornitore / Controparte / Comune; anomalia "Immobili senza natura o funzione". Dati sul DB locale (2026-10-03): natura assegnata a 177 immobili (125 ricavati dalla funzione, 47 decisi con l'utente, 5 dei 7 con solo l'aggregato), 229 utenze con la nota `Ex gestore manutenzione Access: <valore>`, spunta sul contratto Engie del servizio luce (125 utenze "Fornitore"), 20 righe orfane di `invoice_budget_chapter` cancellate. Restano 6 immobili da classificare (2 segnaposto "ex contatore disattivato" senza natura né funzione). Restano per la parte 2 i campi doppi elencati sopra.

**Parte 2 fatta in v1.9.1** (spec `docs/superpowers/specs/2026-10-03-campi-doppi-design.md`): note aggiuntive e specifiche unite in `notes` (177 utenze), deposito cauzionale nullable (554 zeri → non noto), `utility_code` → "Codice cliente fornitore", numero ordine unico (`order_number` eliminato, il contratto 640 spostato in `consip_order`, etichetta "Numero ordine (ODA)"), 91 indirizzi di fornitura uguali a quello di immobile/impianto svuotati, una sola relazione fattura-capitoli. Restano fuori: `budget_chapters.supply_type` (voce 17), `utility_types`, `associated_building` (voce 4), catasto (voce 2). `schema:log` propone ancora DROP/ADD delle FK di `invoice_budget_chapter` e due indici `IDX_…` (servirebbe una migration di soli indici).

Dalla revisione finale di v1.9.1, non bloccanti: commento di `SecurityDepositNullable` ("gli 0 esistenti diventano null") impreciso, la conversione è stata un intervento sui dati; scheda soggetto terzo, colonna "Ordine" invece di "Numero ordine (ODA)"; righe vuote doppie nei template di elenco contratti e utenze; chi aveva salvato la colonna "Numero Ordine" nell'elenco contratti deve riattivare "Numero ordine (ODA)" a mano; export del deposito non formattato quando MySQL restituisce il decimale come stringa (preesistente).

Dalla revisione finale di v1.9.0, non bloccanti:

- immobile con natura ma senza funzione: si può svuotare di nuovo la natura (né la scheda né `assertClassification` lo impediscono; preesistente);
- immobile con funzione ma senza natura: non si salva (il controllo `function_id` disabilitato viene comunque inviato da `getRawValue()`, 400 "Selezionare la tipologia prima della funzione"); nessun immobile in questo stato oggi;
- scheda utenza: il riquadro Manutenzione (come "A carico di") è un'istantanea, non si aggiorna dopo aver cambiato la spunta su un contratto aperto dalla scheda stessa;
- `InvoiceBudgetChapterFk.down()` vuoto: in rollback le FK vanno tolte a mano se servisse.

Gotcha emersi dall'analisi:

- `information_schema.TABLES.TABLE_ROWS` è una stima e conta anche le righe cancellate (es. `contracts` 662 righe, 42 non cancellate; `utilizer_grant` 567, 126; `assets` 477, 190 dopo il passaggio a impianti): contare sempre con `COUNT(*) ... WHERE deleted = 0`;
- l'aggregato immobili sta nella colonna `assets.asset_type_id`, non in una `*_aggregator_id_fk`: il nome non dice cosa contiene;
- `utilities.water_concession` è una colonna `date`: `NULLIF(col, '')` in MySQL dà errore 1525 ("Incorrect DATE value") e blocca l'intera query, usare `IS NOT NULL`;
- `invoice_budget_chapter` non ha FK verso `invoices`: le righe restano orfane quando le fatture vengono rinumerate o cancellate (oggi puntano a id 1–2, le fatture partono da 741);
- utenze collegate a 5–7 contratti di fornitura: non è un errore, sono i rinnovi Consip successivi (storico); per "il contratto attuale" va usato quello non chiuso.

Dati da verificare (2026-10-06, dopo v1.12.0–v1.14.0):

- capitoli "servizio calore" con utenze elettriche: 14837/0 (12 utenze di energia elettrica; esiste 14837/1 "ENERGIA ELETTRICA LOCALI ASSOCIAZIONI", probabile articolo sbagliato) e 14017/0 (4 utenze elettriche): da girare alla ragioneria;
- 11425/0 "CONDIZIONAMENTO E RISCALDAMENTO" lasciato senza tipi utenza (= tutti i tipi): condizionamento elettrico, riscaldamento gas; decidere con la ragioneria;
- 125 utenze attive senza capitolo (segnalazione "Utenze attive senza capitolo di spesa", tutte del contratto 10);
- utenze di connettività aggiunte il 2026-10-06: 3199–3201 attive senza contratto di fornitura, 3198 con "Fornitura attiva" non indicata; date di attivazione e dati della linea (tecnologia, velocità, modem, IP statico) da compilare per tutte le linee.

## 19. Allegati di contratti, immobili e impianti

Richiesta utente (2026-10-05): caricare allegati generici (contratto firmato, determina, ordine ODA, verbali, planimetrie, corrispondenza) sulle schede dei contratti di fornitura e dei contratti immobiliari, con un tab "Allegati" nella scheda. Estesa (2026-10-05) a immobili e impianti: certificazioni (agibilità, prevenzione incendi, conformità impianti), verbali di verifica e manutenzione, planimetrie, visure e atti catastali, schede tecniche.

Base esistente: le foto (`apis/photos/`) sono già polimorfiche (`entity_type` + `entity_id`, oggi immobile, utenza, impianto), salvate su disco nel volume `photos_data` e già incluse in backup e ripristino (`BackupService`). Da approfondire:

- entità nuova `attachments` con lo stesso schema polimorfico (`entity_type` = `contract` / `utilizer_grant` / `asset` / `plant`, poi estendibile) invece di allargare le foto: tipi di file diversi (PDF, documenti, fogli di calcolo, immagini, email `.eml`/`.msg`), nessuna conversione HEIC, nessun limite "10 per entità";
- metadati: nome originale, descrizione, categoria facoltativa per tipo di entità (contratti: contratto, determina, ordine, verbale; immobili e impianti: certificazione, verbale di verifica, planimetria, visura, scheda tecnica; sempre "altro"), data del documento, chi e quando ha caricato;
- limiti: dimensione massima configurabile (le foto hanno `PHOTO_MAX_SIZE_MB`), tipi ammessi (whitelist MIME + estensione), body-parser e proxy di produzione da dimensionare;
- archiviazione: stessa cartella/volume delle foto o volume dedicato; backup e ripristino da estendere, dimensione dei backup;
- permessi: caricamento e cancellazione per Admin/Operatore, lettura per tutti; cancellazione logica come le foto;
- scadenze: certificazioni e verifiche periodiche degli impianti hanno una validità; valutare una data di scadenza facoltativa sull'allegato e un'anomalia "documento scaduto" (dashboard e segnalazioni degli elenchi);
- tab "Allegati" con lo stesso componente in tutte e quattro le schede; nelle schede immobile e impianto convive con il tab Foto;
- eventuale estensione futura a fatture (PDF allegato della fattura elettronica, vedi gotcha FatturaPA della voce 6) e utenze.

**Fatto in v1.22.0** (spec `docs/superpowers/specs/2026-10-12-documenti-design.md`): separati **allegati** (file dell'entità senza scheda: immobili, impianti, singole verifiche, contratti immobiliari e di fornitura; tabella polimorfica `attachments`, volume `attachments_data`, download solo Admin/Operatore) e **atti** (delibere, determine, decreti, ordinanze, atti notarili, autorizzazioni: entità `acts` con estremi, file facoltativi come allegati dell'atto, collegati N-N). Nessuna scadenza sul documento: vedi voce 21. Rimandati: utenze e complessi, estrazione del testo e ricerca nei PDF, verifica della firma digitale, versioni dei file.

## 21. Scadenzario degli obblighi dell'immobile

Emerso nel design della voce 19 (2026-10-12): le scadenze vere non sono dei documenti ma degli obblighi dell'immobile (CPI/SCIA antincendio ogni 5 anni, APE 10 anni, e simili). Da approfondire: uno scadenzario per immobile sul modello delle verifiche degli impianti (`plant_inspections`: tipo, periodicità, ultima e prossima data, segnalazioni), con gli allegati (certificato, attestato) collegati alla singola scadenza come i verbali delle verifiche. Agibilità e dichiarazioni di conformità non scadono e restano allegati.

## 20. Assestato dei capitoli e disponibilità

Fatto in v1.14.0 (stessa spec della voce 14): assestato e stanziamento iniziale sulla riga dell'anno, segnalazioni "oltre l'assestato" e "senza assestato", avviso nella scheda fattura. Resta da decidere: mandati (numero e importo). Da fare sui dati: inserire gli assestati 2026 (al rilascio 35 capitoli usati senza assestato) e completare l'importo dei 12 impegni (senza importo il disponibile è solo un massimo). Testo originale sotto.

Richiesta utente (2026-10-06), partendo dalla schermata "Competenza" del gestionale di contabilità (per capitolo ed esercizio). Dati da riportare, inseriti a mano per capitolo + esercizio:

- **assestato** (obbligatorio): il dato che manca. Calcolati, mai salvati: disponibilità = assestato − impegni (impegni della voce 17), spesa fatturata dell'esercizio (`apis/spending/`), avviso quando impegni o spesa presunta (consumo stimato) superano l'assestato (anomalia per dashboard e segnalazioni dell'elenco capitoli);
- **stanziamento iniziale** (facoltativo): solo per vedere le variazioni nell'anno;
- **mandati** (opzione, numero e importo): riscontro tra pagato e fatture registrate (12 mandati contro 11 fatture = fattura mancante). Costa un inserimento manuale in più: da decidere.

Fuori: FPV, impegni prenotati, pre-impegni, pre-liquidazioni, economie, riaccertamenti, cassa, previsione definitiva dell'anno precedente (contabilità della ragioneria; la spesa degli anni passati è già nella spesa storica, `budget_chapter_spending`).

Da approfondire: tabella dedicata per capitolo + esercizio o colonne su `budget_chapter_spending` (oggi una riga per anno con importo e note); tab della scheda capitolo (oggi "Spesa storica") che mostri per esercizio assestato, impegnato, fatturato e disponibilità.

## 22. Storico di attivazione delle utenze

Fatto in v1.33.0: spec `docs/superpowers/specs/2026-10-19-storico-utenze-design.md`. Per ogni utenza uno storico unico di attivazioni, cessazioni, volture e reintestazioni al Comune (`utility_supply_events`, ciascuno con data richiesta ed effettiva; in sospeso = senza effettiva), da cui si ricavano se era attiva e a carico di chi in un giorno qualunque. Il contratto immobiliare decide per ogni utenza se la voltura segue il contratto o resta al Comune (`utilizer_grant_utility_decisions`); inizio, fine e rinnovo del contratto aprono volture e reintestazioni in sospeso. Le colonne di stato dell'utenza (`supply_active`, `cost_status`, `pending_since`, voltura) sono ricalcolate dal servizio di riconciliazione dopo ogni salvataggio, ogni notte e all'avvio. Segnalazioni nuove: utenze da decidere, attivazioni e cessazioni in sospeso, fatture fuori dai periodi di attività (tolleranza 30 giorni).

Da fare dopo il deploy: controllare i log di `reconcileAll` e la distribuzione di `cost_status`; sistemare a mano le note delle righe di storico create dalla migration con date incoerenti. Non fatto: calcolo di rimborsi tra Comune e controparte per i periodi di voltura in ritardo.

## 23. Letture stimate

Emerso dall'analisi delle fatture ACA (2026-10-19): le fatture riportano letture con tipo «Stimata» o reale. Fatto in v1.34.0: flag «Stimata» (`utility_consumptions.is_estimated`) su letture e periodi; nel calcolo ogni giorno prende il dato da periodi reali, poi letture reali, poi periodi stimati, poi letture stimate; le stime coperte dal reale sono «superate» (in grigio nel tab Consumi). Spec `docs/superpowers/specs/2026-10-19-letture-stimate-design.md`. Resta nella voce 6 il parser del PDF/XML della fattura che valorizza il flag; i conguagli scritti come consumi negativi non sono gestiti (da valutare quando l'import ne trova uno).

**Letture miste in una fattura** (emerso 2026-10-20, v1.39.1): l'import fa una rilevazione per utenza e periodo della riga, e il flag «stimata» vale per utenza su tutta la fattura; dal PDF il consumo è un solo valore per utenza. Una fattura di 2 mesi con un mese a lettura reale e uno stimato diventa quindi una rilevazione stimata per intero (nessun doppio conteggio: il reale successivo la rende «superata»). Soluzione possibile: regola «tabella letture» che legge dal PDF più righe (data, lettura, tipo) e crea una rilevazione per intervallo, ciascuna col suo flag. Da verificare col prossimo ciclo di fatture ACA, l'unico fornitore senza contatori elettronici: se compaiono letture miste nella stessa fattura, riprendere la voce.

## 24. Stima e previsione della spesa

Emerso con la voce 17 (2026-10-23): con gli impegni reali e lo speso per impegno, serve una stima macro del fabbisogno: dallo storico per capitolo (e per contratto) capire se gli impegni dell'esercizio basteranno e quanto impegnare per l'esercizio successivo. Nessun dettaglio per utenza: basta una stima. Da progettare a parte.

- **Fatto in v1.56.0** (spec `docs/superpowers/specs/2026-11-11-fabbisogno-convenzione-design.md`): fabbisogno della convenzione CONSIP per capitolo ed esercizio, calcolato dalle utenze (luce e gas) degli ordini, bozze comprese (v1.55.0); cache `consip_agreement_forecasts` riallineata dopo ogni riconciliazione degli impegni e ogni notte alle 4:30; costo unitario proposto (ultimi 92 giorni) o a mano; segnalazioni «Impegni insufficienti» e «Variazione di bilancio da chiedere». Prova di validità sul DB locale (convenzione luce, calcolo «come al 31/12/2025» contro il fatturato vero del 2026): +10,4 % sul totale, scarto mediano per capitolo 17 %.
- **Resta**: canoni a corpo e fatture senza righe per utenza (oggi non proiettati: l'ammanco risulta gonfiato, il tab ne mostra l'importo); contratti di fornitura senza convenzione; acqua e connettività; andamento dei consumi calcolato su pochi mesi quando lo storico parte da meno di due anni (nella prova: 1,43 usato contro +24 % vero); impegni condivisi tra due convenzioni contati per intero in entrambe; avvisi via email (voce 27).
- **Fatto in v1.62.0** (spec `docs/superpowers/specs/2026-11-27-capitoli-per-destinazione-design.md`, rilascio a): destinazioni di spesa su immobili e impianti, destinazione + natura sui capitoli, capitolo dell'utenza ricavato (sola lettura) con origine e spesa pagata altrove; l'import della contabilità non scrive più il capitolo dell'utenza; quote AUTO degli esercizi chiusi congelate su impegno ed esercizio.
- **Fatto in v1.63.0** (spec `docs/superpowers/specs/2026-11-30-fabbisogno-per-tipo-design.md`, rilascio b): pagina «Fabbisogno» per tipo di utenza (luce, gas, acqua, connettività, Misti) al posto del fabbisogno della convenzione: per ogni capitolo, anno in corso (fatturato, previsto, rimanenza, da impegnare, esito impegnare → spostare anche riducendo impegni in eccesso → variazione) e anno dopo (previsto contro stanziamento iniziale); costo unitario per utenza o a mano per tipo, aumento % per l'anno dopo; utenze «a bollette»; cache `chapter_forecasts`; segnalazioni «Impegni insufficienti» sui capitoli e «Variazione di bilancio da chiedere» dalla cache; tolti tab, prezzi e cache per convenzione.
- **Resta**: canoni a corpo e fatture senza righe per utenza (oggi mostrati a parte, la mancanza risulta gonfiata); impegni non di fornitura sullo stesso capitolo (possibile «basta» falso); ordini in bozza non più usati dal fabbisogno; avvisi via email (voce 27).
- **Da tenere d'occhio**: il bundle iniziale del frontend è a 3,03 MB su 3,2 MB di limite: le pagine e i tab nuovi vanno caricati in lazy loading o con `@defer`.

## 25. Nuovo contratto che sostituisce più contratti

Richiesta 2026-10-23: un nuovo contratto di fornitura può sostituirne N (es. accorpamento di più ordini). Oggi **Nuovo contratto con queste utenze** clona un solo contratto. Basta che nel tab **Utenze** della scheda contratto, accanto al collegamento della singola utenza, si possano collegare tutte le utenze di un altro contratto (scelto da select). Fatto in v1.47.1: utenze non attive escluse salvo spunta; i contratti sostituiti si chiudono a mano (chiusura automatica come nel rinnovo, se servirà, in una voce nuova).

## 26. Import giornaliero dalla contabilità (Tinn) e impegni pluriennali

Emerso 2026-10-25 dalla correzione una tantum con le liquidazioni 2025–2026 (`docs/claude/data.md`). Obiettivo di UtenzePA sulla spesa: **programmare a inizio anno** capitoli e impegni e **accorgersi in tempo** quando il preventivato sta per essere superato (voce 24), non replicare la contabilità. Per questo niente nuove funzioni contabili finché non è chiaro come importare il DB Tinn ogni giorno (in studio).

- **Import giornaliero**: capitoli (stanziamento, assestato), impegni e liquidazioni da Tinn. Le liquidazioni dicono da quale impegno è stata pagata ogni fattura (abbinamento per numero + data fattura: ~95% al primo colpo): righe con l'impegno della liquidazione come scelta manuale, l'allocazione automatica resta solo per le fatture non ancora liquidate. Il capitolo dell'utenza e i collegamenti impegno ↔ contratto si correggono in anagrafica quando le liquidazioni dicono altro (non fattura per fattura).
- **Impegni pluriennali**: in Tinn lo stesso numero d'impegno ha una riga per ogni esercizio di competenza (es. 2026/528: 32.000 € + 536,94 €); da noi numero = un solo esercizio, quindi le liquidazioni di un'altra competenza sforano l'impegno. Serve la chiave numero + esercizio di competenza (migration). Importo degli impegni degli anni passati = importo definitivo, non il residuo.
- Fatture pagate da più impegni (una manciata l'anno): oggi escluse dalla correzione; con l'import vero, ripartizione per capitolo dell'utenza.
- **Opzionale (riuso)**: spenta di default (variabile d'ambiente + stato nel DB, come l'import PEC); formato neutro (capitoli, impegni, liquidazioni) in tabelle di appoggio, Tinn = un adattatore, altri enti un altro adattatore o un CSV con lo stesso tracciato; driver Firebird con import dinamico solo se l'adattatore è attivo, nessun driver Firebird nel backend: l'adattatore Tinn è un container opzionale (profilo compose) che ripristina il backup e produce i CSV del formato neutro; nessun valore dell'ente nel codice; sola lettura sulla contabilità.
- Tinn (2026-10-25): schema visto su un DB di un altro ente (uguale al 99%): Firebird 3 (ODS 12.0, dialect 1, importi double), backup `gbak` ripristinabile; capitoli `GFBIPRN1`, impegni `GFIMDEN1` (competenza = `ANNO`), liquidazioni `GFLIQUN1` → registro fatture `GFPNCGN1` con IdentificativoSdI (`FE_ID_SDI_S`). Design e fasi: `docs/superpowers/specs/2026-10-25-import-contabilita-design.md`. Da verificare sul DB del Comune: importo definitivo vs residuo, campi di assestato/iniziale, charset, trasporto (SFTP/FTPS).
- **Stato delle fasi** (spec sopra): fase 1 (annualità dell'impegno, impegni pluriennali) fatta in v1.48.0; fase 2 (quote d'impegno della fattura) fatta in v1.49.0: l'impegno è della fattura e non più della riga (`invoice_commitment_shares`), automatico = una quota per tutto l'importo, «Dividi a mano» per le fatture pagate da più impegni, segnalazione delle quote che non tornano col totale; le fatture con contratto e senza righe (canoni) hanno la quota automatica solo se gli impegni del contratto nell'esercizio sono tutti sullo stesso capitolo, altrimenti vanno divise a mano nel tab «Impegni». Fase 3 fatta in v1.50.0: formato neutro (tre CSV caricati da Impostazioni → Contabilità, solo Admin), interruttore nel DB + `ACCOUNTING_IMPORT_DISABLED`, anno di partenza; con l'import acceso la contabilità vince: capitoli del perimetro creati, esercizi del capitolo e impegni allineati (quelli a mano non presenti tolti), fatture pagate mancanti create dal registro, IdentificativoSdI completato, quote `ACCOUNTING` dalle liquidazioni, contratti degli impegni dal CIG e dalle fatture pagate, capitolo dell'utenza dall'ultimo esercizio liquidato; sola lettura sui dati importati, tre segnalazioni. Provata sul DB locale con l'estrazione Tinn dal 2023 (2026-10-27): 4.914 fatture create (soprattutto 2023–2024, prima dell'avvio di UtenzePA), 5.045 fatture 2025+ con le quote della ragioneria, assestati uguali a Tinn, secondo caricamento senza modifiche. Da tenere d'occhio: le liquidazioni su impegni del perimetro verso fornitori non in anagrafica (es. TIM, ~700) e gli impegni del perimetro senza contratto finiscono nelle segnalazioni; righe di spesa a mano di capitoli rinumerati negli anni (2023–2024) vengono tolte perché la contabilità non ha quel numero. Fase 4 fatta (2026-10-27, spec `docs/superpowers/specs/2026-10-27-adattatore-tinn-design.md`): container `tinn` opzionale (profilo compose) che ogni notte scarica il backup via SFTP, lo ripristina con Firebird 5 ed estrae i tre CSV in una cartella condivisa; UtenzePA li carica da solo, sezione «Scaricamento automatico» con «Esegui ora» in Impostazioni → Contabilità, segnalazione «Contabilità non aggiornata». Estrazione sul backup del Comune identica alla bozza (24.874 capitoli, 12.755 impegni, 40.644 liquidazioni dal 2023). Dopo il primo rilascio: aggiungere `tinn` alla matrice di `ghcr-cleanup.yml` e rendere pubblico il pacchetto GHCR `utenzepa-tinn`.

## 27. Avvisi attivi

Emerso dal piano a lungo termine (2026-11-11, fase 2): oggi ogni scadenza e segnalazione va cercata in dashboard. Riepilogo periodico via email delle scadenze in arrivo e delle segnalazioni nuove, a chi deve agire. Da approfondire: destinatari per area (legato alla voce 8), frequenza, cosa entra nel riepilogo, se l'invio passa da comunicaPA o dal mailer interno.

## 28. Registro degli interventi di manutenzione

Emerso dal piano a lungo termine (2026-11-11, fase 4): le verifiche periodiche degli impianti ci sono, gli interventi no. Per impianto e immobile: data, ditta (soggetto terzo), contratto di manutenzione (voce 7), descrizione, esito, costo facoltativo, verbale come allegato. Non è una gestione dei ticket: si registra a intervento fatto.

## 29. Costo totale dell'immobile

Emerso dal piano a lungo termine (2026-11-11, fase 4): nella scheda immobile il costo annuo completo, calcolato e mai salvato: utenze (già in `apis/spending/`), manutenzione (voci 7 e 28), canoni dei contratti immobiliari passivi, spese condominiali (voce 4). Da approfondire: ripartizione dei costi di contratti e impianti che servono più immobili.

## 30. Energia: indicatori e confronto tra edifici

Emerso dal piano a lungo termine (2026-11-11, fase 5): consumo e costo per metro quadro e per funzione, confronto tra edifici simili, consumi fuori norma, produzione del fotovoltaico. Base: `buildDailyConsumption` e le statistiche delle utenze del capitolo (v1.52.0). Servono le superfici degli immobili (voce 2). Da approfondire: dati esterni (gradi giorno, APE), perimetro degli edifici confrontabili.

## 31. Togliere la «Tipologia uso contatore»

Decisione dell'utente (2026-12-02): l'anagrafica `utility_types` non serve, la finalità di un'utenza si legge dall'immobile o dall'impianto collegato. Resta solo il tipo contatore (`hard_type`: acqua, luce, gas, internet, fisso nel codice, con colori e icone fissi) come colonna dell'utenza.

- Migration: `utilities.hard_type` dal tipo collegato, poi via `utility_type_id_fk`, `utility_types` e `budget_chapter_utility_types` (i capitoli filtrano per `hard_type`, che `budget_chapters.hard_type` già ha).
- Da rivedere: ~48 file backend (fabbisogno per tipo, anomalie, spesa, import PEC, contabilità, mappa) e ~36 frontend (filtro Tipo utenza, chip, pagina «Tipi utenza» e voce di menu, schede capitolo e utenza), backup/restore.
- Installazione nuova: la migration `DefaultUtilityTypes` non serve più.

## 32. Passaggio a PostgreSQL e Drizzle

Decisione dell'utente (2026-12-17, issue #583 chiusa): niente MySQL 9 (migrazione dei dati senza vantaggi, la 8.4 LTS è supportata fino al 2032 circa); il passo da valutare è PostgreSQL, come comunicaPA (`postgres:18`), poi Drizzle al posto di TypeORM. Due fasi separate, mai insieme.

- Perché PostgreSQL: DDL transazionale (oggi una migration interrotta lascia lo schema a metà: regole dello scratch path e del watcher), indici parziali per l'unicità tra i non cancellati (oggi indici funzionali con `synchronize: false`: `UQ_utilities_code`, `UQ_budget_chapters_destination`), tipi range ed exclusion constraint per i periodi (righe di fattura, periodi a carico, attivazioni), `generate_series` per le serie mensili, tipi rigorosi (niente troncamenti silenziosi), PostGIS se servirà alla mappa.
- Costi: confronti case-insensitive oggi impliciti nella collation MySQL (ricerche `LIKE`, unicità di P.IVA, CF e matricola: `citext` o indici su `lower()`), SQL a mano MySQL nei `*.sql.ts` e nei `*.queries.ts` (`GROUP_CONCAT`, `DATE_FORMAT`, `IFNULL`, `DATEDIFF`, `CURDATE`, backtick), 93 migration da sostituire con una baseline PostgreSQL, modulo backup/restore (dump MySQL), trasferimento una tantum dei dati di produzione (pgloader o export/import, conteggi a confronto), job CI `migrations`, `integration` e `mysql-image`, `docker-compose.yml` e note di rilascio.
- Spike fatto (2026-12-17, branch locale `spike/postgresql`): entity con 15 cambi di tipo (`datetime`, `tinyint`, `longtext`), baseline di 64 tabelle e 37 enum, dati locali copiati senza perdite (script `.cache/copy-mysql-to-pg.ts`), API avviata su PG: 43 GET su 70 già giusti, i 500 tutti da funzioni MySQL; 168 test d'integrazione su 169 fermi sulle fixture in SQL MySQL (`?`, backtick). Stima confermata: 1–2 settimane.
- Fatto su MySQL senza cambiare comportamento (2026-12-17, provato con `scripts/api-snapshot.mjs`: 180 GET identici): boolean con `true`/`false`, `COALESCE`, `CURRENT_DATE`, `EXTRACT`, `CASE`. Restano: `DATE_FORMAT`, `GROUP_CONCAT`, JSON (`JSON_OBJECT`, `JSON_ARRAYAGG`, `JSON_LENGTH`), `DATE_ADD`/`INTERVAL`, `LAST_DAY`, `line-year.ts`, backtick, fixture dei test, seed delle 19 migration con dati, `ON UPDATE CURRENT_TIMESTAMP`, backup/restore.
- Fase 2, Drizzle (o Kysely): SQL tipizzato e migration generate leggibili al posto di TypeORM (drift, `invalidWhereValuesBehavior`, entity fuori dal DataSource senza `forFeature`); un modulo alla volta, solo a PostgreSQL stabile.

## Riunione di presentazione all'ufficio (2026-10-21)

Presentazione del software ai colleghi dei lavori pubblici. Accesso per ora in sola lettura per tutti (credenziali del PC, dal Cruscotto); chi inserisce cosa lo decide il dirigente in una riunione successiva. Principio condiviso: l'app diventa la fonte di verità e chi lavora su un immobile o un impianto carica i dati che recupera.

Ordine di lavoro sui dati proposto: geolocalizzare immobili e impianti → dati catastali → agganciare le utenze (contatore anche lontano dall'impianto che alimenta) → scadenze delle verifiche.

Richieste emerse:

- **Dashboard per ruolo** (voci 8 e 16): oggi circa 100 segnalazioni tutte insieme ("se tutto è allarme niente è allarme"); chi segue un ambito (ascensori, antincendio, contratti immobiliari…) deve vedere solo le sue. Più avanti notifiche email delle scadenze.
- **Elenco impianti con scadenza della verifica** (voce 3): colonna con prossima scadenza/stato della verifica, per vedere per tipo (es. impianti elettrici) quali sono senza verifica o scaduti. Il dato c'è già in `plant_inspections`.
- **Export MEF** (voce 2): obiettivo la comunicazione del 2027. Le vie corrette dal collega nel tracciato MEF non sono state importate (l'import ha preso solo catasto e dati mancanti): allinearle dopo la geolocalizzazione, con controllo manuale delle differenze app ↔ MEF prima di sovrascrivere.
- **Vie validate** da toponomastica/catasto (voce 2): oggi testo libero senza controllo.
- **Terreni e particelle in mappa** come layer, con foglio e particella proposti dalla posizione (voce 2, già prevista).
- **Contratti finali dell'azienda speciale** con i singoli assegnatari (voce 1): oggi c'è solo il contratto quadro Comune ↔ azienda.

Dati da sistemare (non codice): fontane di via Marinelli/via Aldo Moro geolocalizzate tutte nello stesso punto e alcune classificate come presa d'acqua; ecocompattatore da censire come impianto con la sua utenza; ~17 pompe di sollevamento da posizionare con chi le conosce; presidi antincendio con verifiche successive al 2022 non caricate.

Non bug: impianto con utenza collegata senza icona in mappa = livello Utenze spento.

Fuori perimetro confermato: censimento arboreo (sezione a parte), singoli pali della pubblica illuminazione (ci si ferma al contatore/quadro).

## Archivio 4_IMMOBILIARE: stato degli import

Archivio dell'ufficio patrimonio classificato il 2026-10-15 (12.191 file, script e report in `.audit-w/immobiliare/`: `classifica_report.md`, `import_*_report.md`). Import una tantum solo sul DB locale (produzione via export). Stato per area:

| Area | File | Stato |
|---|---:|---|
| 01_CONSISTENZE_CENSIMENTI | 168 | fatto: consistenze 2025 antincendio e ascensori (impianti, presidi, verifiche, determine di manutenzione), censimento antincendio 2025, planimetrie DWG aggiornate |
| 01_MUNICIPIO | 138 | da fare: vulnerabilità sismica (39), finanziamenti, progetti |
| 02_APPARTAMENTI E CASE COMUNALI | 488 | parziale: documenti dei contratti; da fare catasto (55), utenze/volture (49), **condominio (36)** |
| 02_FABBRICATI / 03_SCUOLE | 3.607 | parziale: documenti degli immobili (antincendio, collaudi), impianti elettrici delle scuole (progetto 2011, DiCo), contratti mancanti; il resto da vagliare |
| 03_AREE… / 2_DEMANIO e ATTRAVERSAMENTI | 236 | fatto: contratti di attraversamento RFI e canoni |
| 03_AREE… / 3_ILLUMINAZIONE PUBBLICA | 1.047 | parziale: solo contratto Engie 2024–2033 e documenti |
| 03_AREE… / 6_TRASPORTI | 396 | parziale: solo autostazione TUA (68) |
| 03_AREE… / 8_FONTANE | 296 | parziale: rimodulazione giugno 2025 (fontane dismesse, utenze cessate) |
| 04_SPORT, 06_SOCCORSO, 07_ATTIVITA SOCIALI, 08_FORZE DELL'ORDINE | 1.523 | parziale: documenti dei contratti immobiliari; il resto da vagliare |
| **06_CONDOMINI** | 105 | **da fare**: nessun import (con i 36 delle case comunali, 102 file classificati «Condominio»). Il condominio è un tipo particolare di complesso (voce 4): dall'analisi dei file si decide quali dati servono (quote e spese condominiali, amministratori come soggetti terzi) |
| ACQUISTI IMMOBILI | 104 | parziale: acquisto via Verrotti 60 (D.C. 29/2024) |
| federalismo demaniale | 203 | fatto: atti di trasferimento e contratti PEB |
| 05_CULTURA E MANIFESTAZIONI | 1.597 | da fare |
| 05 VIDEOSORVEGLIANZA | 219 | da fare |
| 09_CIMITERO | 451 | da fare |
| 10_CHIOSCHI E CASETTE ACQUA | 187 | da fare |
| ALTRI FABBRICATI | 842 | da fare |
| ricostruzione immobili | 509 | da fare |
| registri agibilità 1986–2023 | 2 | fuori scope (edilizia privata) |

Contratti immobiliari: 339 attivi, 167 senza immobile (`contratti_abbina_report.md`, 6 abbinabili da foglio/particella).

## Fuori scope (decisioni prese)

- **Registro agibilità 1986–2023**: edilizia privata (SUE), non patrimonio comunale.
- **Pratiche lavori** (CUP, gare, SAL, espropri): archivio progetti; al massimo in futuro un elenco "interventi per immobile".
- **Assegnatari case comunali "canoni 2017"** (305 righe con nucleo familiare): non si importano, dati personali eccedenti; basta il report da 45 righe con oscuramento (voce 1).
- **Incassi/pagamenti dei canoni**: il registro contratti non gestisce rate né pagamenti.
