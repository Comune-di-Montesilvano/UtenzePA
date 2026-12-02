# Elenchi: design comune

Data: 2026-12-02. Riferimento: pagina **Utenze** (`pages/utilities/`), approvata dall'utente come modello
("questo design è la bibbia, va applicato ovunque").

## Perché

Gli elenchi sprecavano metà schermo in filtri e pulsanti, avevano barre di scorrimento doppie, colonne
inutili, colori e stati decisi pagina per pagina, numeri formattati in modi diversi e ordinati come testo.
L'obiettivo è che ogni elenco si legga e si usi allo stesso modo, con la tabella al centro.

## Obiettivi

- Stessa struttura, stessi pezzi e stesso comportamento su tutti gli elenchi.
- Colori, stati e numeri definiti una volta sola per tutta l'app.
- Con le colonne predefinite, a 1424×760 nessuno scorrimento orizzontale e nessuna barra in più.

## Non obiettivi

- Nessuna modifica alle API (i filtri collegati lavorano sui dati già caricati).
- Nessun cambio alle schede (dialog) delle entità, salvo i badge di stato che leggono `entity-status`.
- Le tabelle dentro le schede (`app-linked-table`) restano come sono.

## Anti-obiettivi

- Una pagina che ridefinisce un colore, uno stato o un formato numerico per conto suo.
- Perdere dati dall'Esporta CSV togliendo colonne dalla tabella.

## Regole

### Struttura della pagina

```
.app-list-page            flex column a tutta altezza (anche il margine in fondo di .content)
  .app-list-head          h1 + .list-subtitle sulla stessa riga
  app-list-filters        ricerca + 3 filtri in linea (outline, segnaposto = nome) + Filtri
    app-list-signals      pulsante Segnalazioni (icona report + numero) con menu
    toolbar della tabella ng-template #toolbar della data-table, [inline]="true":
                          Colonne e Esporta come icone con tooltip, poi «Nuova …»
  .app-list-body          scorre solo .app-list-scroll; paginatore attaccato al fondo
```

La data-table espone `@ViewChild('toolbar', {static: true}) toolbarTpl` e la pagina lo proietta con
`ngTemplateOutlet` dentro `app-list-filters`. Elenchi senza filtri (impostazioni semplici): stessa
struttura, la barra contiene solo ricerca e azioni.

### Tabella

- `class="app-list-table"` dentro `.app-list-scroll`; niente `min-width` né `width: 100%` in linea.
- Colonne strette (`width: 1%`); una colonna larga per elenco: `cell-grow` (testo principale) o
  `cell-long` (testo lungo, `.clamp` a due righe + tooltip, 160–360px).
- Cella principale: `cell-title` (grassetto) + `cell-sub` (seconda riga grigia), tag «Eliminato» lì.
- Riga grigia sotto un tag: `cell-sub cell-sub-short` (larga quanto il tag, puntini, tooltip).
- Numeri: classe `num` (allineati a destra, cifre tabulari), formattati con `formatNumber`/`formatEuro`.
- Nessuna colonna ID. Quasi tutte le colonne `mat-sort-header`.
- Riga cliccabile: `tr[appListRow]` (clic/Invio apre la scheda, Ctrl/clic centrale = nuova scheda con
  `?selectedId=` se la pagina dichiara `sheetRoute()`), ultima aperta evidenziata.
- Azioni di riga: colonna `actions` `stickyEnd` con `app-row-menu` (⋮ compatto 32px: Apri,
  Elimina/Ripristina), solo per chi può eliminare.
- Ordinamento ricordato per elenco (`list-sort:<label>`), numeri in forma di testo ordinati come numeri
  (accessor comune in `AbstractDataTableComponent`).

### Colori e stati

- Unica fonte: `core/helpers/entity-status.ts` (stati → `{tone, label, icon}`) e i token di `styles.scss`
  (`--tone-*`, `--type-*`). Nei componenti nessun colore esadecimale.
- Cessato/scaduto/sforato = `danger` o `warn`, mai grigio.
- Tipo utenza sempre con `app-type-chip` (colore e icona del tipo; fornitura cessata = grigio con icona
  barrata). Stesso chip nelle opzioni e nel campo dei filtri.

### Numeri

`core/helpers/number-format.ts`: punto per le migliaia sempre (anche a 4 cifre), virgola per i decimali.
Niente `toLocaleString('it-IT')` nei componenti.

### Filtri

- Massimo 3 in linea, resto nel dialog «Filtri»; chip dei filtri attivi sotto la barra.
- Menu con voci basse (`lf-panel`, 32px), largo quanto il contenuto (autocomplete 340px).
- Filtri collegati: un filtro con `facet` mostra solo i valori presenti nei risultati, col numero,
  quando è attivo un altro filtro, la ricerca o una segnalazione; il valore scelto resta sempre.
- Fornitori/soggetti: prima quelli in uso, poi gli altri.

### Paginatore

Globale: 40px, «Righe per pagina», select senza riquadro, frecce senza bordo, conteggio grigio, linea
sottile sopra. 25/50/100 ricordate.

### Colonne

Per ogni elenco: togliere dalla tabella le colonne vuote (quasi sempre), ripetute in un'altra colonna o
inutili in un elenco (coordinate, date di dettaglio); restano nell'Esporta CSV (`exportOnlyColumns`).
Colonne predefinite che stanno nello schermo senza scorrere.

## Approcci considerati

1. **Pezzi comuni + applicazione pagina per pagina** (scelto): componenti/direttive/classi già nati
   nello spike, ogni elenco li adotta. Le pagine restano libere nel contenuto delle celle.
2. Una tabella generica configurata da JSON: uniforme ma rigida per celle ricche (chip, tag, due righe),
   riscrittura totale di 19 elenchi. Scartato.
3. Solo CSS globale: non copre riga cliccabile, toolbar nella barra, filtri collegati. Scartato.

## Elenchi coinvolti

Con `AbstractDataTableComponent`: immobili, funzioni, tipologie, capitoli, impegni, convenzioni CONSIP,
contratti di fornitura, fatture, utenti, soggetti terzi, utenze (fatto), tipi utenza, contratti
immobiliari. Con tabella propria: impianti, atti, complessi, tipi di atto, destinazioni di spesa,
log attività.

## Lasciato a chi costruisce

Scelta delle colonne da togliere/aggiungere per ogni elenco (criteri sopra), quali filtri ricevono
`facet`, la colonna larga di ogni tabella.

## Verifica

Build di produzione, lint, test Vitest dei pezzi nuovi (`number-format`, `facetOptions`,
`ListRowDirective`), controllo a 1424×760 di ogni elenco (nessuno scorrimento orizzontale con le colonne
predefinite), guida aggiornata.
