# Fabbisogno per tipo di utenza — design

Data: 2026-11-30. Rilascio (b) di `2026-11-27-capitoli-per-destinazione-design.md`, voce 24 della roadmap. Sostituisce il fabbisogno della convenzione (`2026-11-11-fabbisogno-convenzione-design.md`, v1.56.0). Minor (migration). Stato: approvato.

Legenda: **[utente]** = detto dall'utente; **[scelta mia]** = decisione di chi ha scritto il design, da contestare se non convince; il resto sono fatti verificati sul DB locale il 30/11/2026.

## Perché

L'ufficio deve rispondere a due domande, per ogni tipo di utenza (luce, gas, acqua, connettività) **[utente]**:

1. **Quest'anno**: per pagare la luce fino al 31/12 bastano i soldi? Se no, su quale capitolo manca, e si risolve impegnando, spostando da un capitolo dove avanza o chiedendo una variazione?
2. **L'anno prossimo**: con lo stanziamento previsto, devo spostare somme tra capitoli o chiedere più soldi?

Oggi il fabbisogno sta nella scheda di ogni convenzione CONSIP: copre solo luce e gas, solo le utenze con un ordine della convenzione, e per avere il quadro di un tipo bisogna aprire una convenzione alla volta. Il servizio fa il conto a mano in Excel (`Stanziamento2027.xlsx`), con una proiezione lineare dai mandati che sottostima (fatture arrivate e non liquidate escluse, gas invernale trattato come costante).

## Decisioni dell'utente

- Pagina a sé, **divisa per tipo di utenza**, non per convenzione **[utente]**.
- Tutte e due le domande, anno in corso e anno dopo **[utente]**.
- Anche l'acqua **[utente]**; quando arriveranno i consumi reali dell'acqua, il calcolo li deve usare **[utente]**.
- Quando su un capitolo manca e su un altro dello stesso tipo avanza, la proposta è lo spostamento, anche nell'anno in corso **[utente]**.
- Approccio A (sotto) **[utente]**.
- Prima il fabbisogno, poi la sistemazione delle convenzioni (trovare quelle attive), in un lavoro separato **[utente]**.

## Obiettivi

1. Pagina **Fabbisogno** nel menu Spesa, un tab per tipo.
2. Per l'**anno in corso**, per tipo e per capitolo: fatturato, previsto fino al 31/12, rimanenza degli impegni, esito (basta / impegnare / spostare / variazione).
3. Per l'**anno dopo**, per tipo e per capitolo: spesa prevista dell'anno intero contro lo stanziamento dell'anno dopo, proposta di spostamenti tra capitoli dello stesso tipo, richiesta di fondi in più o somme liberabili.
4. Un solo calcolo per tutti i tipi: consumo × costo unitario dove ci sono consumi, spesa storica altrimenti.
5. Export `.xlsx` per la ragioneria.
6. Segnalazioni lette da una cache per capitolo, non più per convenzione.

## Non obiettivi

- Scrivere impegni, variazioni o spostamenti: la pagina propone, non scrive.
- Ripartire un capitolo misto su più tipi (vedi «Capitoli con più tipi»).
- Prevedere il mercato: l'anno dopo è ai prezzi di oggi, più un aumento facoltativo.
- Filtro e stato «attiva» delle convenzioni: lavoro successivo **[utente]**.
- Canoni a corpo e fatture senza righe per utenza: restano un limite dichiarato, come oggi.

## Anti-obiettivi

- **Due numeri diversi per la stessa cosa**: totale del tab, export e segnalazioni vengono dallo stesso giro di calcolo.
- **Falsi allarmi**: restano soglie e copertura minima della v1.56.0.
- **`GET /anomalies` lento**: legge la cache, mai un ricalcolo.
- **Dati dell'ente nel codice**: nessun capitolo, nome o soglia per ente.

## Approcci

- **A. Fabbisogno per capitolo, staccato dalla convenzione (scelto)**: perimetro = utenze del capitolo, qualunque contratto; riusa le funzioni pure di `spending/agreement-forecast.ts` (consumo atteso, andamento, costo unitario, spesa giornaliera) generalizzate a ogni tipo. È l'unico che risponde per ogni tipo e segue il riordino dei capitoli. Costo: smontare il fabbisogno della convenzione.
- **B. Somma dei fabbisogni delle convenzioni** più una convenzione fittizia per i contratti senza: poco lavoro, ma acqua e connettività non hanno convenzioni, gli impegni condivisi tra convenzioni restano contati due volte.
- **C. Solo spesa storica per tutti**: semplice, ma luce e gas perdono il calcolo validato (+10,4 % sulla prova della v1.56.0).

## Perimetro

**Utenze** **[scelta mia]**: non cancellate, con un capitolo (`budget_chapter_code_fk`, ricavato o a mano). Un'utenza conta nei giorni in cui il costo è del Comune (`utility_supply_events`: fuori dalla cessazione in poi e dalla voltura fino alla reintestazione, come `inChargeSql`); non serve più un ordine della convenzione. Per i giorni futuri conta se oggi è attiva e a carico del Comune; una cessazione già richiesta con data futura la ferma da quella data.

Utenze senza capitolo: in fondo a ogni tab, riga «Senza capitolo» con spesa e previsto, fuori dai totali di confronto (non c'è un capitolo con cui confrontarle), con il numero in evidenza.

**Tipo del capitolo** **[scelta mia]**: `budget_chapters.hard_type` se valorizzato (v1.62.0); altrimenti il tipo delle sue utenze. Oggi i 94 capitoli hanno tutti `hard_type` null.

**Capitoli con più tipi** **[scelta mia]**: un capitolo senza `hard_type` con utenze di tipi diversi (oggi `15048/0` SPRAR luce+gas, `14837/0` luce+gas, `14460/0` luce+acqua) va in un tab **Misti**, presente solo se ce n'è almeno uno. Stanziamento e impegni sono del capitolo e non si dividono: nel tab Misti il confronto è sul capitolo intero, con la spesa divisa per tipo solo come dettaglio. Non entrano nelle proposte di spostamento degli altri tab. Un capitolo con `hard_type` valorizzato ma utenze di un altro tipo va nel tab del suo `hard_type` ed è segnalato nella riga (utenze di tipo diverso: da correggere in anagrafica).

## Il calcolo

Si riparte dalle funzioni pure di `backend/src/apis/spending/agreement-forecast.ts`, spostate o rinominate in un file per capitolo (es. `spending/chapter-forecast.ts`), con spec. Cosa cambia rispetto alla v1.56.0:

**Giorni.** Esercizio in corso: 1/1–31/12 dell'anno di Roma. Anno dopo: 1/1–31/12 dell'anno dopo. Niente più orizzonte degli ordini.

**Giorno già fatturato**: quota reale della riga (`lineShare`), fatture rifiutate e compensate escluse (`NOT_REJECTED_SQL`, `NOT_OFFSET_SQL`), righe di qualunque fattura dell'utenza. Invariato.

**Giorno non fatturato**: costo previsto, in quest'ordine (uguale per **tutti i tipi**):

1. consumo dello stesso giorno dell'anno prima (`buildDailyConsumption`) × andamento del tipo × costo unitario;
2. presunto annuo dell'utenza diviso sui giorni × costo unitario;
3. **ripiego sulla spesa**: spesa media giornaliera dell'utenza dalle righe degli ultimi 12 mesi;
4. niente: utenza esclusa ed elencata («senza dati»).

**Righe senza periodo** (bollette d'acqua con solo la data della fattura, viste sul DB locale) **[scelta mia, dopo la revisione]**: oggi `dailySpend` le somma e divide per 365, e nel fatturato dell'esercizio entrano senza coprire giorni, quindi i giorni restano previsti e la spesa si conta due volte. Regola nuova, al posto dei punti 1–3 per l'utenza: se negli ultimi 12 mesi più di metà dell'importo dell'utenza viene da righe senza periodo, l'utenza si stima **a bollette**: anno = bolletta mediana degli ultimi 12 mesi × bollette all'anno (frequenza osservata, 4 se non si ricava); previsto dell'esercizio = anno − tutto il già fatturato dell'esercizio (righe con e senza periodo), minimo 0; anno dopo = anno. Le bollette di conguaglio molto alte (es. 17.284 € contro una mediana di 3.836 €) non spostano la mediana. Le altre utenze escludono le righe senza periodo dal punto 3 e le contano solo nel fatturato. Origine della stima: «a bollette».

L'acqua oggi finisce quasi tutta al punto 3 o «a bollette» (36 utenze su 183 con consumi); passa al punto 1 da sola quando arrivano letture o consumi **[utente]**.

**Andamento** **[scelta mia]**: per tipo su tutte le utenze del tipo (non più per convenzione), ultimi 90 giorni contro gli stessi dell'anno prima, tra 0,7 e 1,5, 1 senza dati. Per l'anno dopo vale lo stesso andamento.

**Costo unitario** **[scelta mia, confermata dopo la revisione]**: per utenza, spesa ÷ consumo delle sue righe negli ultimi 92 giorni con consumo (stessa regola di `proposedPrice`, applicata alla singola utenza); se l'utenza non ne ha, il **prezzo del tipo** = `proposedPrice` sull'insieme delle utenze del tipo (il calcolo di oggi, non la mediana). Per utenza perché nello stesso tipo convivono tariffe molto diverse (illuminazione pubblica, bassa e media tensione); lo scarto rispetto alla v1.56.0 si misura e si scrive nella PR. La testata del tab mostra il prezzo del tipo. **A mano per tipo** (Admin, Operatore): sostituisce il prezzo di tutte le utenze del tipo finché non si torna al proposto («ipotesi di prezzo»). Sostituisce i prezzi a mano per convenzione (`consip_agreement_prices`).

**Aumento per l'anno dopo** **[scelta mia]**: percentuale facoltativa per tipo (default 0), salvata come il prezzo a mano, applicata solo al previsto dell'anno dopo.

## Le due risposte

Per ogni capitolo, esercizio in corso:

- **Fatturato** = giorni reali; **Previsto** = giorni non fatturati fino al 31/12;
- **Impegnato** = annualità dell'esercizio degli impegni non cancellati del capitolo (tutti, non più solo quelli collegati a ordini di una convenzione: sparisce il doppio conteggio degli impegni condivisi) **[scelta mia, dopo la revisione]**. Impegni per canoni o servizi sullo stesso capitolo gonfiano la rimanenza senza che le loro fatture future siano previste (possibile «basta» falso): la riga mostra a parte la rimanenza degli impegni non collegati a contratti di fornitura delle utenze del capitolo;
- **Rimanenza** = impegnato − quote spese nell'esercizio (`COMMITMENT_SPENT`): le fatture arrivate sono già tolte, quindi il fatturato non entra più nel confronto;
- **Da impegnare** = assestato − impegnato (`chapter-year.ts`);
- **Saldo** = rimanenza + da impegnare − previsto. **Mancanza** = −saldo se negativo; **Avanzo** = saldo se positivo, diviso in impegno in eccesso (rimanenza − previsto, se positivo) e non impegnato (il resto).

Esito per capitolo con mancanza, nell'ordine **[utente + scelta mia sull'ordine]**:

1. **impegnare** fino al «da impegnare» del capitolo stesso;
2. **spostare** il resto da capitoli dello stesso tipo con avanzo (proposta greedy di `simulateMoves`: prima il capitolo con l'avanzo più grande). Si sposta prima il non impegnato del capitolo che cede, poi l'impegno in eccesso **[utente: anche le somme impegnate, la norma contabile lo consente]**: per queste la proposta dice di ridurre l'impegno indicando quale (es. «ridurre l'impegno 2026/528 di 3.000 € e spostare su 12191/0»), scegliendo gli impegni del capitolo con la rimanenza più alta;
3. **variazione** in aumento per quello che resta.

In testa al tab **[scelta mia, dopo la revisione]**: saldo del tipo = somma dei saldi dei capitoli (Misti esclusi, Senza capitolo a parte). Saldo ≥ 0 = «basta» (con gli spostamenti proposti se qualche capitolo manca); saldo < 0 = «mancano X €», X = −saldo, che è anche la variazione proposta in totale. Sotto, le azioni: impegnare (somma), spostare (somma, di cui da impegni da ridurre), variazione. Lo stesso numero esce da pagina, export e segnalazioni.

**Pagato altrove** **[scelta mia, confermata dall'utente]**: previsto e fatturato seguono il capitolo dell'utenza, la rimanenza il capitolo dell'impegno; la ragioneria paga spesso un'utenza da un altro capitolo (`paid-elsewhere.sql.ts`). Due capitoli dello stesso tipo possono quindi risultare uno «manca» e uno «avanza» per la stessa cifra, con uno spostamento proposto che riallinea i capitoli all'utenza: è coerente col riordino, che vuole proprio questo. Il saldo del tipo non cambia. La riga del capitolo mostra «pagato altrove» degli ultimi 12 mesi, e il limite è scritto nella guida.

Anno dopo, per ogni capitolo: **Spesa anno prima** (reale), **Previsto anno dopo** (anno intero × (1 + aumento)), **Stanziamento anno dopo** (`budget_chapter_spending.initial_budget` dell'anno dopo, da Tinn; se manca, assestato dell'anno in corso, segnalato), **Differenza**. In testa: totale del tipo con «spostare» (le mancanze si coprono con gli avanzi dello stesso tipo, con la proposta di spostamenti) o «chiedere X € in più», e le somme liberabili se il totale avanza.

Soglie e copertura **[scelta mia, dalla v1.56.0]**: un capitolo «manca» solo oltre 200 € e oltre il 5 % del confronto (rimanenza o stanziamento); copertura sotto il 60 % = «dati insufficienti», nessuna segnalazione. La copertura conta i giorni calcolati da dati reali o da consumi (punti 1–2), non dal ripiego sulla spesa (3–4): per l'acqua sarà spesso bassa, e la regola delle segnalazioni va bene così; la tabella mostra comunque i numeri.

## Dove si salva

Cache nuova per capitolo ed esercizio (corrente e successivo): fatturato, previsto, copertura, origine prevalente della stima, `computed_at` **[scelta mia]**. Impegnato, rimanenza, stanziamenti si leggono al momento (sono già calcolati altrove e cambiano con la contabilità).

Ricalcolo dell'intera cache (non per convenzione): ogni notte dopo consumi e riconciliazione (cron proprio, al posto di `AGREEMENT_FORECAST_CRON`), dopo ogni riconciliazione degli impegni riuscita (`onReconciled`, come oggi), dopo il ricalcolo dei capitoli ricavati, al salvataggio di prezzo o aumento a mano, col pulsante **Ricalcola**. Giri in coda come oggi: uno solo alla volta, le richieste durante un giro ne fanno partire uno dopo.

Il dettaglio per utenza (consumo atteso, costo unitario, origine) si calcola all'apertura del capitolo e non si salva; lo stesso giro riscrive la cache di quel capitolo, così riga e dettaglio coincidono.

Nessun audit, nessuna `update_date` toccata.

## Cosa si toglie

- Tab **Fabbisogno** della scheda convenzione: al suo posto un collegamento «Fabbisogno» alla pagina, sul tab del tipo prevalente (per numero) delle utenze degli ordini della convenzione; senza utenze, il primo tab **[scelta mia]**.
- `GET /consip-agreement/:id/forecast`, prezzi per convenzione, cache `consip_agreement_forecasts`, tabella `consip_agreement_prices`, `chapterNeeds`, il tab «Richiesta alla ragioneria». La migration copia in quella nuova, per tipo, il prezzo a mano salvato più di recente, se c'è **[scelta mia]**.
- Segnalazione `agreements_commitments_short` (elenco convenzioni): sostituita da **`chapters_commitments_short`** (capitoli dove la rimanenza non basta) su dashboard, elenco Capitoli ed elenco Impegni. `chapters_variation_needed` resta, letta dalla cache nuova: tipi con saldo negativo, sui capitoli a cui la proposta assegna la variazione **[scelta mia]**. Il badge «Impegni insufficienti» della scheda convenzione sparisce.

## Interfaccia

Pagina **Fabbisogno** (menu Spesa, tutti i ruoli in lettura):

```
Fabbisogno     [Luce] [Gas] [Acqua] [Connettività] [Misti]      Ricalcolato 30/11 04:30  ⟳
┌ 2026: mancano 18.400 €                ┐ ┌ 2027: chiedere 25.000 € in più        ┐
│ impegnare 6.000 · spostare 9.000 ·   │ │ spostamenti tra capitoli: 40.500 €    │
│ variazione 3.400                      │ │ costo unitario 0,31 €/kWh · aumento 0% │
└───────────────────────────────────────┘ └────────────────────────────────────────┘
Anno in corso
 Capitolo  Descrizione  Utenze  Fatturato  Previsto  Rimanenza  Da impegnare  Esito          Copertura
 12191/0   ...          13      40.100     6.200     4.000      2.000         impegnare 2.200  92 %
Anno dopo
 Capitolo  Spesa 2025  Previsto 2027  Stanziato 2027  Differenza  Proposta
Senza capitolo: 4 utenze, 1.200 €
```

- Costo unitario e aumento per tipo nella testata del tab, con il valore proposto, il campo a mano e «Torna al proposto» (Admin, Operatore).
- Clic su un capitolo: utenze con consumo atteso, costo unitario, previsto e origine della stima; clic sull'utenza apre la scheda (`EntityNavigatorService`).
- Spostamenti proposti in un riquadro per anno, con i capitoli escludibili **[scelta mia, dopo la revisione]**: l'esclusione vale solo nella pagina e non si salva (`simulateMoves` resta nel frontend); segnalazioni ed export usano sempre la proposta senza esclusioni, calcolata nel backend con la stessa funzione pura.
- Export `.xlsx` (`core/helpers/xlsx.helper.ts`): un foglio per tipo con le due tabelle, un foglio «Spostamenti», un foglio «Legenda».
- Tooltip sulle intestazioni come nel tab Esercizi del capitolo (v1.62.1).
- Pagina caricata in lazy loading: il bundle iniziale è vicino al limite (roadmap 24).

**Guida operatori** (stessa PR, data in testa): sezione nuova «Fabbisogno per tipo» (come leggere esito e proposte), aggiornare «Gestire una convenzione CONSIP» (tab tolto), segnalazioni per elenco, problema frequente «Il fabbisogno dice che mancano soldi» (Causa / Soluzione / Apri un ticket se).

**Roadmap** (stessa PR): voce 24, rilascio b fatto; restano canoni a corpo e avvisi email.

## Limiti dichiarati

- Utenze pagate dalla ragioneria su un altro capitolo: spostamenti proposti tra capitoli dello stesso tipo che riallineano all'utenza; il saldo del tipo è giusto.
- Impegni per canoni o servizi sullo stesso capitolo: possono dare un «basta» falso (mostrati a parte).
- Fatture senza righe per utenza (canoni): i giorni non risultano fatturati e vengono previsti, mentre le quote riducono la rimanenza: mancanza gonfiata. Il tab mostra l'importo di queste fatture per capitolo.
- Acqua stimata quasi tutta dalla spesa finché non arrivano i consumi.
- Finché i capitoli non sono battezzati (variazione in corso) il calcolo usa i capitoli di oggi: i numeri per capitolo cambiano dopo il riordino, quelli per tipo no.
- Bollette d'acqua mancanti (es. palacongressi 2026: nessuna bolletta arrivata) diventano previsto pieno.

## Verifica

- Spec delle funzioni pure: tutte le vie del giorno non fatturato, utenza «a bollette» (conguaglio alto, righe miste con e senza periodo, nessun doppio conteggio), saldo del tipo, spostamento da non impegnato prima che da impegno in eccesso, cessazione futura, capitolo misto, ordine delle azioni (impegnare → spostare → variazione), soglie e copertura, aumento solo sull'anno dopo.
- Integrazione (`*.int-spec.ts`): un tipo con due capitoli, uno che manca e uno che avanza → spostamento proposto; cache riscritta dopo `onReconciled`.
- `anomalies.service.spec.ts`: mock posizionali e `toHaveBeenCalledTimes` aggiornati.
- Migration up → down → up; `schema:log` pulito.
- Sul DB locale: confronto del previsto 2026 di luce e gas con quello della v1.56.0 per le stesse utenze (scarto atteso piccolo, scritto nella PR); prova «come al 31/12/2025» per l'acqua contro il fatturato vero del 2026.
- E2E Playwright: tab Luce, clic su capitolo, prezzo a mano, export.

## Lasciato a chi costruisce

Nomi di file, tabelle, colonne, endpoint e componenti; forma della cache; query di caricamento (attenzione ai volumi: ~750 utenze × 2 anni di giorni); orario del cron; taratura delle soglie se la prova sul DB lo suggerisce, dichiarandolo nella PR.
