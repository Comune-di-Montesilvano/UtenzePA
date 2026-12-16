# Avvisi di lavori programmati e-distribuzione — design

Data: 2026-12-16

## Perché

e-distribuzione avvisa per email («LAVORI PROGRAMMATI», da `no_reply@notifiche.e-distribuzione.com`) le interruzioni di corrente programmate sulle forniture del Comune: una riga per POD con indirizzo, giorno e orario. L'avviso arriva oggi su una casella personale e dice solo POD e indirizzo stradale, che non bastano a capire **cosa resta senza corrente** (una pompa di sollevamento, una scuola, un ufficio). UtenzePA sa già, per ogni POD, quale immobile o impianto alimenta: deve leggere l'avviso, aggiungere questi dati e girarlo a un elenco di persone.

## Obiettivi

- Leggere gli avvisi da una casella dedicata, senza intervento umano.
- Copiare la mail originale e, per ogni POD citato, aggiungere utenza, immobili e impianti alimentati.
- Inoltrare l'avviso arricchito a **tutti** gli indirizzi di un elenco unico (nessuno smistamento per destinatario).
- Un avviso si inoltra una volta sola, anche se la casella viene riletta.

## Non obiettivi

- Telegram: escluso per ora (stessi dati, canale in più).
- Smistamento per tipo di impianto, destinazione o immobile.
- Calendario delle interruzioni, mappa, storico consultabile oltre al registro minimo (sotto).
- Interpretare il tipo di avviso (lavori, annullamento, rinvio): lo dice la mail originale, copiata così com'è.
- Avvisi di altri distributori: si aggiungono dopo.

## Anti-obiettivi

- Leggere la casella personale di qualcuno: solo una casella dedicata.
- Scrivere sulla casella (flag, spostamenti, cancellazioni): sola lettura, come la PEC.
- Perdere un avviso in silenzio: se il testo non si riconosce o l'invio fallisce, deve vedersi.
- Inoltrare due volte lo stesso avviso.

## Vincoli

- La casella si crea sul server di posta del Comune (Postcow) e si indica nel portale e-distribuzione come indirizzo per le notifiche, o riceve una regola di inoltro.
- Produzione: l'API non è esposta (solo il frontend pubblica una porta), quindi niente webhook in entrata.
- Riuso in altri enti: funzione spenta senza configurazione, nessun dato del Comune nel codice.
- Invio con l'`EMailerService` SMTP già presente (`USERNAME_EMAIL`, `HOST_EMAIL`, …).

## Approcci considerati

- **A. Casella dedicata letta in IMAP — scelto.** Si riusa lo schema dell'import PEC: client IMAP in sola lettura, cron, registro dei messaggi. Non dipende da caselle personali ed è riusabile.
- B. Leggere la casella personale con un filtro sul mittente: scartato, perché UtenzePA avrebbe accesso alla posta personale e la funzione si fermerebbe al cambio di password o di persona.
- C. Webhook dal server di posta verso UtenzePA: scartato, perché in produzione l'API non è raggiungibile e serve configurazione su Postcow.

## Come funziona

### Lettura

- Variabili `OUTAGE_IMAP_HOST`, `OUTAGE_IMAP_PORT` (993), `OUTAGE_IMAP_TLS` (true), `OUTAGE_IMAP_USER`, `OUTAGE_IMAP_PASSWORD`. Senza host, utente o password la funzione è «non configurata», senza errori. Le variabili vanno in `docker-compose.yml` (`${VAR:-}`), `.env.example` e nella guida di installazione.
- Il client IMAP dell'import PEC (`ImapPecMailbox`) va reso generico (config come parametro: lo è già) e riusato. INBOX in sola lettura, messaggi con UID oltre l'ultimo letto.
- Cron ogni 15 minuti (`OUTAGE_NOTICE_CRON`, fuso Europe/Rome). Interruttore nel DB (stato singolo, come `invoice_import_state`) + `OUTAGE_NOTICES_DISABLED=true`, default in dev (non si inoltrano avvisi veri dal PC di sviluppo).
- Si inoltrano solo gli avvisi con almeno un giorno di interruzione da oggi in poi (giorno di Roma); quelli con tutti i giorni passati si registrano come `SKIPPED_OLD`. La regola vale sempre (primo avvio, riaccensione dopo uno spegnimento, UIDVALIDITY cambiata): niente avvisi vecchi mandati a tutti, nessun avviso ancora utile perso. *Chiamata del builder.*

### Principio: copia dell'originale, righe dei contatori arricchite

Decisione dell'utente: UtenzePA **non interpreta** il tipo di avviso (lavori, annullamento, rinvio: lo dice la mail originale). Copia la mail di e-distribuzione così com'è (oggetto e testo) e aggiunge, sotto ogni riga che contiene un POD, di quale fornitura si tratta. Qualunque formato futuro passa senza modifiche al codice.

### Quali mail

- Tutte le mail con mittente del dominio `e-distribuzione.com` (anche sottodomini), qualunque oggetto. Le altre si registrano come `IGNORED`.
- Mail inoltrata da un'altra casella (regola di inoltro o inoltro a mano): si accetta se il dominio compare nel mittente, nel testo inoltrato o in un allegato `message/rfc822`; in quel caso si copia la mail originale annidata, se c'è. *Chiamata del builder.*
- Email reale di esempio (14/12/2026, non nel repo: contiene POD e indirizzi del Comune; il fixture va anonimizzato): `multipart/alternative` con `text/plain` e `text/html`, accenti rovinati nel charset («verr�»). La parte `text/plain` contiene comunque tag `<ul><li>…</li></ul>`, una riga per `<li>`; riga osservata: `IT001E69139020 - V MAREMMA SN MONTESILVANO il 18/12/2026 dalle ore 09:30 alle ore 17:25`. Nessun allegato.

### Arricchimento

- POD = codice luce `IT\d{3}E\w{8,9}` trovato nel testo (normalizzato come nel resto dell'app: maiuscolo, senza spazi, 15 caratteri → 14). Non si interpreta il resto della riga.
- Nell'HTML: dopo l'elemento che contiene il POD (es. il `<li>`) si inserisce un blocco con i dati sotto; nel testo semplice: righe rientrate sotto la riga del POD. Il resto della mail resta identico.
- Dati per POD (utenza non cancellata con `utility_id` = POD):
  - utenza: stato (attiva / cessata / a carico di, da `cost_status`), codice cliente;
  - immobili collegati: nome, funzione, indirizzo, destinazione di spesa;
  - impianti collegati: nome, tipo, indirizzo, destinazione, e i loro immobili;
  - link alla scheda (`<URL frontend>/utilities?selectedId=<id>`) se è configurata la nuova variabile `APP_PUBLIC_URL`, altrimenti niente link (oggi nessuna variabile ha questo scopo: `CORS_ORIGIN` può contenere più origini e non va riusata).
- POD non in anagrafica: «Fornitura non presente in UtenzePA».
- Mail senza nessun POD riconosciuto: si inoltra lo stesso, uguale all'originale (stato `SENT`, `pods_count` = 0).

### Inoltro

- Una mail per avviso a tutti gli indirizzi dell'elenco, in Ccn per non esporre l'elenco (`EMailerService.sendMail` oggi ha solo `to`: va esteso con `bcc`). Mittente = casella SMTP di UtenzePA, testo semplice + HTML.
- Oggetto: quello originale con prefisso `[UtenzePA] ` (es. `[UtenzePA] LAVORI PROGRAMMATI`). In testa al corpo una riga: «Avviso di e-distribuzione ricevuto il <data ora>. Sotto ogni fornitura UtenzePA indica cosa alimenta.»
- Non si inoltrano: stessa mail già inoltrata (stesso `Message-ID`, o stesso testo normalizzato negli ultimi 30 giorni = `DUPLICATE`, es. inoltrata a mano e arrivata anche diretta); mail con date `gg/mm/aaaa` nel testo tutte passate (giorno di Roma) = `SKIPPED_OLD`, per non mandare avvisi scaduti al primo avvio o alla riaccensione. Mail senza date: si inoltra. *Chiamate del builder.*
- Invio fallito (`sendMail` = false) = `SEND_FAILED`, ritentato a ogni giro per 24 ore dall'arrivo; poi resta in errore con anomalia.

### Registro (tabella `outage_notices`)

Un record per messaggio letto: `message_id` (unico), `uid_validity`, `uid`, mittente, oggetto, data di ricezione, stato (`SENT`, `IGNORED`, `SEND_FAILED`, `SKIPPED_OLD`, `DUPLICATE`), hash del testo, POD trovati (JSON: POD, id utenza o null), `sent_at`, `recipients_count`, errore. Il corpo non si salva: si rilegge dalla casella per i ritentativi e per l'invio di prova.

### Impostazioni (solo Admin)

Pagina Impostazioni → «Avvisi e-distribuzione»:
- interruttore (spento se la casella non è configurata, con il motivo);
- elenco dei destinatari (indirizzi email, validati; aggiunta e rimozione);
- stato: ultimo giro, ultimo errore, ultimi 20 avvisi del registro con stato e numero di forniture;
- «Leggi ora» (`POST /outage-notices/run`) e «Invia di prova» (manda all'elenco l'ultimo avviso registrato, marcato «PROVA» nell'oggetto).

### Anomalie

- `outage_notices_failed`: avvisi `SEND_FAILED` degli ultimi 30 giorni.
- `outage_notices_stale`: funzione accesa e nessun giro riuscito da più di 2 ore.

### Guida

Sezione nuova nella guida operatori: cos'è, come si attiva (casella, portale e-distribuzione, destinatari), cosa contiene l'inoltro, problemi frequenti (invio fallito, fornitura non presente in UtenzePA).

## Lasciato al builder

- Nomi dei file, del modulo e delle rotte, nel rispetto delle convenzioni (`apis/outage-notices/`, query in `*.queries.ts`).
- Forma esatta dell'HTML dell'email (sobria, leggibile anche da mobile).
- Fixture: email reale anonimizzata (indirizzi e POD fittizi, nessun dato personale).
