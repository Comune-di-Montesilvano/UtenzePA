# Fabbisogno: canoni, anno dopo senza andamento, pagina divisa per anno — design

Data: 2026-11-30. Correzione e rifacimento della pagina di `2026-11-30-fabbisogno-per-tipo-design.md` (v1.63.x). Minor (migration). Stato: approvato.

Legenda: **[utente]** = detto dall'utente; **[scelta mia]** = decisione di chi ha scritto il design, da contestare se non convince; il resto sono fatti verificati sul DB locale il 30/11/2026.

## Perché

L'utente ha aperto la pagina Fabbisogno della v1.63 e non ci capisce niente, e i numeri non tornano **[utente]**: «prima mancavano 240 mila euro per l'anno prossimo, ora a momenti ci avanzano» **[utente]**.

Cause verificate sulla luce:

1. **Capitolo a canone letto come vuoto.** Il capitolo 13504/0 «Canone servizio luce pubblica illuminazione – quota energia» ha 125 utenze ma si paga con fatture del contratto senza righe sulle utenze (12 fatture mensili, 661 mila € nel 2025; 10 fatture, 576 mila € nel 2026). Il calcolo legge solo le righe delle utenze: fatturato e previsto zero. Conseguenze:
   - 2027: i 790 mila € stanziati risultano liberi e coprono tutti gli altri capitoli («avanza 528 mila»). Senza quel capitolo, gli altri capitoli luce danno −261 mila €: i «240 mila» dell'utente.
   - 2026: propone di ridurre di 93.678 € l'impegno 2024/566/1, che è l'impegno del canone.
2. **Anno dopo gonfiato.** I giorni del 2027 si stimano dallo stesso giorno dell'anno prima × andamento dei consumi del tipo (+18 % sulla luce), anche con aumento a 0: 2027 = 899 mila € contro 746 mila € del 2026 sugli stessi capitoli.
3. **Prezzo a mano copiato.** La migration ha copiato il prezzo della convenzione (0,4144 €/kWh) come costo a mano della luce; le bollette reali stanno a circa 0,48 €/kWh. Il previsto è sottostimato.
4. **Utenze senza capitolo fuori dal conto.** 53 utenze luce, 24.864 € previsti, non compaiono nei totali.
5. **Pagina illeggibile.** Testata a sigle («impegnare 0 · spostare … riducendo impegni · variazione 0»), anno in corso e anno dopo mescolati, 9 colonne, etichette come «pagato altrove» e «impegni non di fornitura» in prima vista, costo a mano in primo piano.

## Decisioni dell'utente

- Il canone del servizio luce è **fisso all'anno da contratto**, ma il fornitore comunica gli aumenti: per il 2027 **+35 %** **[utente]**.
- L'aumento del canone vale **solo per il canone**; le bollette hanno il loro aumento **[utente]**.
- La pagina va **divisa per anno corrente e anno successivo** **[utente]**; approvata la proposta di pagina sotto («va bene, fissa il progetto») **[utente]**.

## Obiettivi

1. Ogni capitolo conta due parti di spesa: **consumi** (utenze, come oggi) e **canoni** (fatture del capitolo senza righe sulle utenze). Nessun capitolo con spesa reale risulta vuoto.
2. Anno dopo = spesa dell'anno in corso stimata × aumento, senza andamento nascosto. Aumento dei consumi per tipo, aumento del canone per capitolo.
3. Gli impegni di un capitolo con canone non vengono mai proposti da ridurre.
4. Le utenze senza capitolo entrano nei totali come riga a sé, segnalata.
5. Pagina con due schede, **{anno} · quest'anno** e **{anno+1} · anno prossimo**, ognuna con: una frase di risposta, l'elenco numerato di cosa fare, una tabella con poche colonne. Parametri (costo a mano, aumenti, canone annuo) in un pannello separato.
6. Export `.xlsx` allineato alle due schede.

## Non obiettivi

- Scrivere impegni, variazioni o spostamenti: la pagina propone, non scrive (come oggi).
- Leggere il canone dal contratto: non c'è un campo «canone annuo» sul contratto di fornitura; si ricava dalle fatture o si scrive a mano nel fabbisogno.
- Ripartire le fatture miste (righe su utenze + righe senza utenza nella stessa fattura): limite dichiarato, vedi sotto.
- Toccare le convenzioni CONSIP: lavoro successivo **[utente]**.

## Anti-obiettivi

- Un capitolo con spesa reale che risulta libero e finanzia gli altri.
- Un numero dell'anno dopo più alto dell'anno in corso senza un aumento scritto da qualcuno.
- Una proposta che taglia l'impegno di un contratto a canone.

## Approcci

- **A. Correggere il calcolo esistente e rifare solo la vista** **[scelta mia, scelto]**: funzioni pure di `spending/chapter-forecast.ts` estese (parte canoni, anno dopo annualizzato), service che compone le due parti, frontend riscritto in due schede. Tiene cache, segnalazioni, trigger e API già in produzione.
- B. Riscrivere il modulo da zero: più pulito, ma butta via ricalcolo in coda, cache, segnalazioni e test già verdi; niente da guadagnare.
- C. Canone come «tipo di capitolo» scelto a mano: più semplice da calcolare, ma l'utente dovrebbe marcare ogni capitolo, e i canoni di altri contratti (connettività, servizi) resterebbero fuori. Scartato: la parte canoni generica copre tutti i casi senza configurazione.

## Il calcolo

### Parte consumi (utenze)

Come oggi (`utilityYears`), con due cambi:

- **Anno in corso**: invariato (fatturato + giorni non fatturati a carico del Comune; storico stesso giorno × andamento, presunto annuo, spesa media, «a bollette»). L'andamento resta solo qui: serve a stimare dicembre dai dati di dicembre dell'anno prima.
- **Anno dopo** (nuovo): per utenza, `totale anno in corso / giorni contati anno in corso × giorni a carico anno dopo`, poi × (1 + aumento del tipo). Giorni contati = giorni fatturati + giorni previsti dell'anno in corso (`days` di `FcUtilityYear`); giorni a carico anno dopo = giorni dell'anno dopo in `chargeIntervals` (cessata = 0, attivata a metà anno = annualizzata). Utenze «a bollette»: `billsYear × quota a carico dell'anno dopo` (come oggi) × (1 + aumento del tipo). Utenza con 0 giorni contati nell'anno in corso: anno dopo = 0. **[scelta mia]** Niente più andamento sull'anno dopo.

### Parte canoni (nuova)

Canone del capitolo = quote d'impegno sugli impegni del capitolo di fatture **senza alcuna riga su utenze** (stessa regola di `sharesWithoutLines`: fatture non cancellate, non rifiutate, non compensate).

- **Fatturato canoni anno in corso** = quote con `fiscal_year` = anno in corso.
- **Canone annuo** = a mano sul capitolo se scritto, altrimenti somma delle quote di fatture con data fattura negli ultimi 365 giorni fino a oggi. **[scelta mia]**
- **Canone finito**: senza canone a mano e senza fatture canone negli ultimi 120 giorni, il canone conta 0 nel previsto e nell'anno dopo (contratto chiuso) e le utenze del capitolo tornano stimate dai consumi. **[scelta mia]**
- **Previsto canoni anno in corso** = `max(canone annuo − fatturato canoni anno in corso, 0)`.
- **Anno dopo canoni** = canone annuo × (1 + aumento del canone del capitolo). Aumento del canone per capitolo **[utente]**, default 0.

- **Tab di un capitolo con canone**: il suo `hard_type`, altrimenti il tipo delle sue utenze (come oggi), altrimenti il tipo delle utenze dei contratti collegati ai suoi impegni (`budget_commitment_contracts` → `contract_utilities`; più tipi = Misti). Senza nessuno dei tre resta fuori dalla pagina (limite dichiarato). **[scelta mia]**
- **Utenze di un capitolo con canone senza righe proprie** negli ultimi 365 giorni: parte consumi 0 (origine «nel canone»), altrimenti la stessa energia conterebbe due volte (canone + presunto annuo × costo unitario). **[scelta mia]**

### Capitolo

- Anno in corso: fatturato = consumi + canoni; previsto = consumi + canoni (= ancora da fatturare); rimanenza, da impegnare, saldo come oggi. La rimanenza è già al netto del fatturato: il confronto è **ancora da fatturare** contro **impegni rimasti + da impegnare**; fatturato e totale anno sono solo informativi. **[scelta mia]**
- Anno dopo: serve = consumi anno dopo + canoni anno dopo; contro stanziamento iniziale dell'anno dopo (o assestato in corso), come oggi.
- **Capitolo con canone** = canone annuo > 0 o fatturato canoni dell'anno > 0. I suoi impegni non entrano mai nelle riduzioni proposte (`currentYearPlan`: per un donatore con canone, `excess` = 0; il suo non impegnato può ancora essere ceduto). **[scelta mia]** Nell'anno dopo, il capitolo con canone cede solo l'eccesso di stanziamento sul suo «serve», come gli altri.
- **Copertura** del capitolo pesata sull'importo, non più sui giorni: quota di fatturato + previsto dell'anno in corso che viene da dati affidabili = fatturato (consumi e canoni), previsto consumi con origine storico o presunto annuo, previsto canoni (a mano o dalle fatture). Non affidabili: previsto da spesa media e «a bollette». **[scelta mia]** Serve perché un capitolo a canone non risulti «dati insufficienti».
- **Segnalazioni**: la cache porta `has_fee`; `forecastAnomalies` applica la stessa regola (nessuna riduzione dell'eccesso di un capitolo con canone), così pagina e segnalazioni coincidono. **[scelta mia]**

### Utenze senza capitolo

Riga «Utenze senza capitolo» in entrambe le schede. Anno in corso: conta solo il **previsto**, che entra nell'«ancora da fatturare» della frase e nel saldo ma non nella variazione (il fatturato è già stato pagato su qualche impegno); non ha impegni, quindi compare in «Cosa fare» come «assegnare un capitolo» a N utenze per X € (non variazione). Anno dopo: il suo «serve» entra nei totali e nella richiesta in più. Le utenze cessate senza capitolo non contano (0 giorni a carico). **[scelta mia]**

### Prezzo a mano

Il costo a mano copiato dalla convenzione resta finché qualcuno non lo toglie (niente migration sui dati). La pagina lo mostra in chiaro nella frase della scheda («costo a mano 0,4144 €/kWh, dalle bollette 0,4785») così si vede subito; l'utente lo toglie con «Torna al proposto». **[scelta mia]**

## Dove si salva

- Nuova tabella `forecast_chapter_settings`: `budget_chapter_id_fk` (unico, FK cascade), `fee_annual` decimal(14,2) null (canone annuo a mano), `fee_increase_pct` decimal(6,2) null, `updated_by_user_id`, `update_date`. Riga senza valori = eliminata.
- `PUT /forecast/chapters/:id/settings` `{fee_annual, fee_increase_pct}` (Admin/Operatore; capitolo inesistente o cancellato = 400; valori negativi = 400; aumento tra −100 e 1000).
- `chapter_forecasts` (cache): una riga per capitolo e anno con `billed`/`expected` = consumi + canoni, `coverage` nuova; aggiunte colonne `fee_billed`, `fee_expected` decimal(14,2) default 0 per il dettaglio, `has_fee` tinyint default 0. Le segnalazioni continuano a leggere `expected` e `coverage`.
- `forecast_settings` (per tipo) invariata: `unit_price`, `increase_pct` (= aumento delle bollette).

## Le due risposte (API)

`GET /forecast/types/:hardType` cambia forma: `current` e `next` diventano autonomi e leggibili.

- `current`: `headline` (`status` ok/short, `need` = fatturato + previsto, `available` = rimanenze + da impegnare, `balance`), `actions` (elenco ordinato di frasi strutturate: `{kind: 'commit'|'move'|'reduce'|'variation'|'assign_chapter', chapter_id, from_chapter_id?, commitment_id?, amount}`), `rows` (per capitolo: fatturato, ancora da fatturare, totale, impegni rimasti, da impegnare, differenza, esito, `fee` {billed, expected, annual, manual, ended}, chip di dettaglio come oggi), riga `without_chapter`.
- `next`: `headline` (`need`, `budget`, `short` = somma mancanze, `surplus` = somma avanzi, `moves`, `extra`), `actions` (`move`/`extra`), `rows` (spesa anno in corso stimata, aumento consumi, aumento canone, serve, stanziato, fonte stanziamento, differenza), riga `without_chapter`.
- `setting` del tipo: costo a mano, proposto, aumento bollette, andamento (solo informativo, usato per l'anno in corso).

Forma esatta dei campi: lasciata a chi costruisce, purché il frontend non ricalcoli nulla tranne la simulazione delle esclusioni negli spostamenti.

## Interfaccia

Tab per tipo in alto come oggi (Luce, Gas, Acqua, Connettività, Misti), poi due schede:

```
Fabbisogno ─ [Luce] Gas Acqua Connettività      Ricalcolato 30/11 17:19  ⟳  Excel  ⚙ Parametri
┌ 2026 · quest'anno ┐┌ 2027 · anno prossimo ┐

2027 · LUCE
┌──────────────────────────────────────────────────────────────┐
│ Servono 1.190.000 €  ·  stanziati 1.427.500 €                │
│ MANCANO 400.000 € su 10 capitoli, AVANZANO 110.000 € su 4    │
│ → spostamenti 110.000 €  +  chiedere in più 290.000 €        │
└──────────────────────────────────────────────────────────────┘
Cosa fare
 1. Spostare 32.156 € da 12191/0 Scuola materna a 15324/1 Palacongressi
 2. …
 9. Chiedere 290.000 € in più: 13504/0 Canone luce 143.000 €, 15324/1 …

Capitolo                    Spesa 2026  Aumento  Serve 2027  Stanziato  Differenza
13504/0 Canone luce (canone)   691.000   +35 %     933.000     790.000   −143.000
15324/1 Palacongressi          173.500   +0 %      173.500     115.000    −58.500
Utenze senza capitolo (53)      24.864             24.864          —     −24.864
                                                      ▸ clic = utenze e origine stima
```

(Numeri del disegno indicativi.)

- **Scheda anno in corso**: frase «Bastano fino al 31/12?» con ancora da fatturare / disponibili (impegni rimasti + da impegnare) / differenza; «Cosa fare» numerato (impegnare X sul capitolo, spostare X da A a B, ridurre l'impegno N di X, chiedere variazione di X, assegnare un capitolo a N utenze); tabella Capitolo · Fatturato · Ancora da fatturare · Totale anno · Impegni rimasti · Da impegnare · Differenza · Esito.
- **Scheda anno prossimo**: come il disegno; aumento del canone modificabile in riga (Admin/Operatore) sui capitoli con canone; esclusione dei capitoli dagli spostamenti come oggi.
- **Dettaglio del capitolo** (clic sulla riga): canone (fatturato, annuo, a mano/da fatture, finito) e utenze (origine della stima, costo unitario, anno in corso, anno dopo); qui i bollini «pagato su altri capitoli» e «impegni non di fornitura».
- **Pannello Parametri** (dialog o pannello laterale, Admin/Operatore): per il tipo, costo a mano con proposto accanto e «Torna al proposto», aumento bollette %; per i capitoli con canone, canone annuo a mano e aumento canone %.
- Copertura: non più colonna; capitoli sotto il 60 % con un'icona di avviso e tooltip «stima con pochi dati».
- Etichette in italiano piano, niente sigle; importi in euro senza decimali nelle frasi, con decimali in tabella.
- Excel: foglio per tipo e anno («Luce 2026», «Luce 2027») con le stesse colonne, foglio «Cosa fare», foglio «Legenda».
- Guida operatori: sezione «Controllare il fabbisogno per tipo di utenza» riscritta, «Il fabbisogno dice che mancano soldi» aggiornata, data in testa.

## Limiti dichiarati

- Fatture miste (righe su utenze e righe senza utenza): la parte senza utenza non conta come canone né come consumo.
- Capitolo con canone senza natura, senza utenze e con impegni senza contratti con utenze: non compare in nessun tab.
- Canone annuo dalle fatture degli ultimi 365 giorni: un aumento già in corso d'anno pesa solo per i mesi fatturati; per un dato esatto si scrive il canone a mano.
- Andamento dei consumi solo per l'anno in corso: un calo o una crescita strutturale dei consumi va messa nell'aumento delle bollette.

## Verifica

- Test delle funzioni pure: parte canoni (fatturato, annuo da 365 giorni, a mano, finito dopo 120 giorni), anno dopo annualizzato (utenza attivata a metà anno, cessata, a bollette, 0 giorni), nessuna riduzione degli impegni di un capitolo con canone, riga senza capitolo nei totali.
- Integrazione: capitolo con sole fatture senza righe ha fatturato e previsto canoni; `PUT /forecast/chapters/:id/settings` (400 sui casi sopra).
- Sul DB locale, luce: 13504/0 con previsto 2026 ≈ canone annuo − 576 mila €, 2027 ≈ canone annuo × 1,35 con aumento 35 %; nessuna riduzione di 2024/566/1; 2027 della luce senza 13504/0 vicino alla somma dei capitoli consumi 2026 (± le utenze attivate o cessate), non più +18 %.
- E2E Playwright: due schede, «Cosa fare», parametri, dettaglio capitolo, export.

## Lasciato a chi costruisce

- Forma esatta del JSON e nomi dei campi.
- Dialog o pannello per i parametri.
- Testo esatto delle frasi e dei tooltip, nel rispetto di «italiano piano».
- Come mostrare i capitoli Misti nelle due schede (stesse schede, senza spostamenti, come oggi).

## Correzioni dopo la verifica sui dati (2026-12-01)

- Canone annuo dalle fatture = il maggiore tra ultimi 365 giorni ed esercizio precedente: con fatture mensili la finestra ne prendeva 11 o 12 a seconda del giorno (13504/0: 622 mila invece di 661 mila).
- Canone stagionale non finito: fatture nell'ultimo anno e, un anno prima, fatture precedenti ma nessuna negli stessi 120 giorni (13509/1: febbraio–giugno ogni anno, 245 mila). Storico letto: due anni.
- Canone finito: il fatturato dell'anno resta, ma il capitolo non è più «con canone» (impegni riducibili, nessun aumento canone, nessuna etichetta).
- Revisione finale: canone solo da fatture di un contratto di fornitura (con utenze collegate); una fattura senza righe di lavori o servizi una tantum rendeva il capitolo «con canone» per 4 mesi. Canone annuo a mano 0 = finito.

## Parametri per contratto e convenzione (2026-12-01, prima del rilascio)

Richiesta dell'utente: l'aumento va per convenzione/servizio (luce = prezzo €/kWh della convenzione + % sul canone Engie), in modo generico. Il canone luce sta su 5 capitoli ma è un solo contratto (id 10, 125 utenze).

- **Tabelle** (al posto di `forecast_chapter_settings`, mai rilasciata): `forecast_contract_settings` (contratto: `usage_increase_pct`, `fee_annual`, `fee_increase_pct`) e `forecast_agreement_settings` (convenzione: `price_current`, `price_next`, `usage_increase_pct`). `forecast_settings` per tipo resta come ripiego (costo a mano, aumento).
- **Anno prossimo di un'utenza**: contratti aperti dell'utenza, prima quelli con convenzione, poi il più recente. Se la convenzione ha prezzo attuale e prossimo, anno prossimo = spesa portata ai giorni + unità × (prossimo − attuale), con unità = spesa / costo unitario dell'utenza; senza costo unitario, o senza i due prezzi, × (1 + aumento %), con aumento = primo non vuoto tra contratti, convenzione, tipo, altrimenti 0. Il prezzo della convenzione è la sola energia: si applica la differenza, mai il rapporto, perché il costo unitario dell'utenza è tutto incluso.
- **Canoni per contratto**: le quote si raggruppano per (capitolo, contratto). Per ogni coppia `chapterFee` sulle sue quote; canone a mano del contratto diviso tra le coppie in proporzione alle fatture degli ultimi 365 giorni (o, senza, dell'esercizio precedente); aumento del canone del contratto; contratto finito (a mano 0, o niente fatture da 120 giorni e non stagionale sul contratto intero) = tutte le coppie finite. Utenza «nel canone» = in un contratto con canone attivo e senza righe proprie negli ultimi 365 giorni (non più per capitolo).
- **Utenze nuove**: attivazione in sospeso con data richiesta = a carico da quella data. Utenza nuova (attivazione effettiva o richiesta negli ultimi 365 giorni o futura) senza nessuna stima (`none`) = spesa giornaliera mediana delle utenze simili dell'anno in corso (stesso tipo e tipologia ARERA, poi stesso tipo; almeno 3), origine «Utenze simili», non affidabile. Utenza non a carico quest'anno ma l'anno prossimo: anno prossimo = somma del costo dei giorni a carico (presunto o storico × costo unitario), altrimenti utenze simili.
- **Residui (punto 2 rivisto)**: resta tutto per annualità. Verifica sui dati: il canone di dicembre arriva a gennaio ed è imputato all'anno prima; ogni esercizio riceve comunque 12 mensilità, quindi «ancora da fatturare» = annuo − quote dell'annualità in corso è quello che peserà sugli impegni dell'anno. La competenza per periodo non lo è (le fatture del canone non hanno periodo, e la competenza sposterebbe una mensilità sull'anno sbagliato rispetto agli impegni).
- **API**: `PUT /forecast/contracts/:id/settings`, `PUT /forecast/agreements/:id/settings` (`?type=` per la vista restituita), tolto `PUT /forecast/chapters/:id/settings`. La vista del tipo porta `contracts` e `agreements` del tipo con i loro parametri.
- **Pagina**: Parametri per tipo (ripiego), convenzioni, contratti (aumento bollette; canone annuo e aumento solo per i contratti con canone). Scheda anno prossimo: colonna «Variazione» (serve / spesa di quest'anno − 1) al posto di «Aumento bollette»; aumento canone in sola lettura (si cambia in Parametri, ora per contratto).
- Verifica sui dati (2026-12-01): la stima «utenze simili» su tutte le `none` dava 400 €/anno a 74 utenze vecchie senza dati (quasi tutte cessate con data ignota): limitata alle utenze nuove (2 utenze luce).
