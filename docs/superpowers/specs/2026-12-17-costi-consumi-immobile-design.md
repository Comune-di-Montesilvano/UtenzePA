# Costi e consumi per immobile e impianto — design

Data: 2026-12-17. Stato: proposta.

## Perché

Domanda dell'operatore: **quanto costa la struttura nel periodo X? Quanta acqua, quanti kWh, quanto gas?**
Oggi la scheda immobile mostra solo la «Spesa da fatture» per anno (Riepilogo, `GET /assets/:id/spending`): niente consumi, niente divisione per tipo, niente periodo libero. Per rispondere bisogna aprire le utenze una per una e sommare a mano.

Caso di prova: **cimitero** (immobile 1998) — 4 utenze acqua, 4 luce, 1 connettività collegate direttamente; un quinto contatore luce (IT001E60692608) è collegato all'impianto 319 «AREA CIMITERO», oggi senza immobile. L'impianto e il cimitero sono distinti e restano scollegati: è solo un esempio della regola «utenze tramite impianto».

## Obiettivi

- Tab **«Costi e consumi»** nella scheda immobile e nella scheda impianto (stesso componente).
- Periodo **dal/al** scelto dall'utente, scorciatoie «Ultimi 12 mesi» (default) e anni.
- **Totale complessivo** in € del periodo + grafico mensile della spesa impilata per tipo.
- **Dettaglio per tipo** (luce, acqua, gas, connettività): spesa €, consumo nella sua unità, costo unitario, numero contatori, copertura del consumo; grafico mensile come quello dell'utenza (fasce F0–F3, reale/stimato, mese coperto in parte) con interruttore **kWh / €** (unità del tipo / euro); filtro «Tutti» o un contatore; tabella per contatore.

## Non obiettivi

- Nessun export (CSV/xlsx) in questo giro.
- Nessuna tabella salvata o cache: calcolo al momento.
- Nessun confronto tra due periodi.
- Nessuna modifica a scheda utenza, capitolo, fabbisogno.

## Anti-obiettivi

- Sommare kWh con m³ o Smc: il totale complessivo è solo in €.
- Numeri diversi da quelli della scheda utenza / capitolo per la stessa utenza e lo stesso periodo: stesse funzioni, stesse regole.
- Contare due volte un'utenza collegata sia all'immobile sia a un suo impianto.
- Spacciare per reale un consumo stimato: copertura sempre visibile (l'acqua del cimitero ha 2 rilevazioni per contatore).

## Approcci considerati

- **A. Calcolo nel backend, un endpoint per perimetro** — scelto. Raccoglie le utenze, riusa `consumption-calculator` (giornaliero, fasce, stime, serie mensile) e la ripartizione pro rata delle righe di `chapter-utility-stats` (`lineShare`, `spendOnDays`, `monthWindows`), somma per tipo e mese. Una chiamata, funzione pura testabile, regole identiche alle altre viste.
- B. Somma nel browser dalle chiamate per utenza — scartato: N chiamate e la spesa mensile pro rata per utenza non esiste, servirebbe comunque un endpoint.
- C. Tabella precalcolata di notte — scartato: dati vecchi, più parti; il calcolo su decine di utenze è immediato.

## Decisioni (dall'utente)

- Tutti i tipi di utenza; aggregato complessivo + dettaglio per tipo, che somma tutti i contatori del tipo.
- Grafico come quello dell'utenza (per mese, per fascia), con interruttore kWh / €.
- Calcolo nel backend; periodo dal/al.

## Design

### Perimetro (utenze)

- **Immobile**: utenze non cancellate collegate direttamente (`utility_assets`) **più** quelle collegate a un impianto non cancellato dell'immobile (`plant_assets` → `utility_plants`). Insieme senza doppioni; ogni utenza porta `via`: `direct` o l'elenco degli impianti (nome) da cui arriva.
- **Impianto**: utenze non cancellate di `utility_plants`.
- Utenze cessate o volturate incluse (il periodo può essere passato); stato in tabella.
- **Utenza a costo zero ignorata del tutto** (decisione utente): senza spesa nel periodo **e** senza consumo nel periodo non compare né nei tipi né nel conteggio contatori né nel totale utenze (es. connettività del cimitero: fibra spenta, convenzione gratuita). *Scelta del costruttore*: un contatore con consumo ma bolletta non ancora arrivata (spesa 0) resta, altrimenti sparirebbe il consumo.
- **Canoni e servizi del contratto** (fatture senza righe su utenze): non contati, nessuna ripartizione — la spesa viene solo dalle righe sulle utenze del perimetro.
- `shared`: utenza collegata anche ad altri immobili (direttamente o tramite impianto) — contata intera, segnalata (come oggi `shared_utilities`).

### Endpoint

`GET /assets/:id/costs?from=AAAA-MM-GG&to=AAAA-MM-GG` e `GET /plants/:id/costs?…`, sola lettura, nessun `@Roles` (come `assets/:id/spending`). `from`/`to` obbligatori, `from ≤ to`, al massimo 10 anni, altrimenti 400. Immobile/impianto inesistente o cancellato = 404 come le altre letture.

Risposta (forma indicativa):

```
{
  from, to,
  total: { spend, utilities },                       // € del periodo, n. utenze
  monthly_spend: [{ month, by_type: {LIGHT: €, …} }], // finestra del grafico
  types: [{
    hard_type, unit,                // unit null per INTERNET
    spend, consumption, unit_cost,  // periodo; unit_cost null senza consumo
    coverage,                       // giorni coperti / giorni a carico del Comune, 0..1
    meters,
    monthly: [MonthlyPoint & { meters_total, meters_covered, spend }],
    utilities: [{ id, utility_code, type_name, status, via, shared,
                  spend, consumption, unit_cost, coverage,
                  monthly: [MonthlyPoint & { spend }] }]
  }]
}
```

Tipi senza utenze non compaiono. Utenze senza `hard_type` (tipo senza natura): gruppo «Altro», solo €.

### Calcolo (funzione pura, `apis/spending/perimeter-costs.ts`)

Per ogni utenza:
- **Consumo giornaliero** = `buildDailyConsumption(records)` e `buildDailyBands(records)` (rilevazioni con fasce: la query `utilityConsumptions` di oggi non legge `consumption_f0..f3`, va estesa o affiancata).
- **Serie mensile** = `computeMonthlySeries(daily, today, bands)` come la scheda utenza (reale, stimato, fasce, giorni coperti), con la finestra estesa all'indietro fino al mese di `from` se è prima (parametro facoltativo nuovo, default invariato). *Scelta*: la finestra resta quella dell'utenza (fino a 12 mesi futuri proiettati, tratteggiati, sommati tra i contatori); in modalità € i mesi futuri sono vuoti. Periodi lunghi = molte barre, il grafico SVG scala in larghezza.
- **Spesa mensile** = `lineShare` della riga su ogni mese (`monthWindows`) — righe da `validLines` (rifiutate escluse, come la spesa per utenza/immobile di oggi; note compensate contate come oggi per utenza/immobile).
- **Totali del periodo**: spesa = Σ `lineShare` sulla finestra; consumo = Σ giornaliero nella finestra come la scheda utenza (dati reali e stime del fornitore `is_estimated`, che `buildDailyConsumption` usa dove il reale manca; niente proiezioni di `computeMonthlySeries`) — *scelta*: numeri identici alla scheda utenza; costo unitario = `spendOnDays` sui giorni con consumo / consumo (regola del capitolo); copertura = giorni con dato / giorni a carico del Comune nella finestra (`inChargeIntervals` dagli eventi di fornitura, come `getSummary`); *scelta*: senza eventi (elenco vuoto = «sempre attiva») i giorni partono da `activated_on`, altrimenti dal primo dato di consumo o dalla prima riga di fattura, così un periodo lungo non conta giorni in cui l'utenza non esisteva.

Per tipo: somma delle utenze. Serie mensile per tipo = somma mese per mese (unione dei mesi; un mese mancante in una serie vale 0); `actual`, `estimated`, `bands`, `estimated_bands`, `spend` sommati; `meters_total` = contatori a carico del Comune in quel mese, `meters_covered` = quelli col mese tutto coperto. `covered_days`/`days` della somma: `days` del mese, `covered_days = days` se tutti coperti, altrimenti il minimo (così il grafico esistente lo disegna «coperto in parte»).

`monthly_spend` = spesa per mese e tipo sulla stessa finestra.

Spesa in € solo fatturata: nessuna stima di spesa futura.

### Frontend

- Componente condiviso `pages/spending/perimeter-costs-tab.component.ts` (`app-perimeter-costs-tab`, input `kind: 'asset'|'plant'`, `id`), servizio in `pages/spending/spending.service.ts`.
- Tab «Costi e consumi» (icona `query_stats`, `aria-label` = etichetta), disabilitato su scheda nuova, dati caricati alla prima apertura del tab: scheda immobile dopo «Impianti»; scheda impianto dopo «Verifiche».
- In alto: campi Dal / Al (datepicker), pulsanti «Ultimi 12 mesi» e gli anni con fatture (dal più recente).
- Riquadro **Totale**: € del periodo, n. utenze; grafico mensile della spesa impilata per tipo (colori `--type-*`).
- Una scheda per tipo (riquadri cliccabili o `mat-tab` interni, scelta del costruttore): € · consumo + unità · €/unità · contatori · copertura (avviso sotto il 60 %, soglia «dati insufficienti» del fabbisogno).
- Dettaglio tipo: selettore «Tutti» / contatore; interruttore **kWh / €** (etichetta = unità del tipo; INTERNET e «Altro» solo €); grafico = `app-consumption-chart` esistente (in modalità € gli passa una serie con `actual = spend`, senza fasce né stimato, unità «€»); periodo scelto evidenziato sul grafico (sfondo dei mesi del periodo: piccola aggiunta al componente, input facoltativo). Tooltip della barra aggregata: «n/m contatori coperti».
- Tabella per contatore (`table.app-simple-table`): codice, tipo, via (diretto / nome impianto), stato, €, consumo, €/unità, copertura, icona «condivisa con altri immobili»; clic = apre la scheda utenza (`EntityNavigatorService`).
- Numeri con `formatNumber`/`formatEuro`; date con `toIsoDate`.
- *Scelta (da confermare)*: il blocco «Spesa da fatture» per anno del Riepilogo immobile (regola diversa: anno di competenza, sole utenze dirette) è sostituito da una riga «Ultimi 12 mesi: € X — vedi Costi e consumi» presa dallo stesso endpoint, con link al tab. Una sola regola nella scheda. `GET /assets/:id/spending` resta (nessun altro uso nel frontend → rimovibile; il costruttore verifica).

### Guida

Nuova sezione in `frontend/public/guida/guida.md` (Operazioni frequenti): «Costi e consumi di un immobile o impianto» — cosa conta (utenze dirette e tramite impianto), periodo, totale solo in €, copertura e stime. Data in testa.

## Verifica

- Spec della funzione pura: perimetro senza doppioni, somma mensile con fasce e contatori senza fasce, copertura, mese coperto in parte, € pro rata su periodo che taglia una riga, finestra estesa a `from`.
- Int-spec dell'endpoint (SQL vero): immobile con utenza diretta + utenza tramite impianto + utenza condivisa; impianto.
- E2E manuale sul cimitero: 4 contatori luce, 4 acqua, connettività solo €; totale = somma dei tipi.

## Lasciato al costruttore

- Nomi esatti di file e tipi, layout fine dei riquadri.
- Riquadri cliccabili vs tab interni per i tipi.
- Release: minor (feature visibile, nessuna migration).
