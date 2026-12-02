# Menu laterale a categorie collassabili — design

Primo passo della revisione della UI. Approvato il 2026-12-02.

## Perché

Il menu laterale è un elenco piatto di 18 voci con due intestazioni fisse (Patrimonio, Gestione economica) e un solo sottomenu (Impostazioni, 11 voci) che si richiude a ogni clic e non ricorda lo stato. Troppo lungo da scorrere, raggruppamento debole.

## Obiettivi

- Categorie collassabili, più di una aperta alla volta.
- Stato aperto/chiuso ricordato (`localStorage`).
- Il gruppo che contiene la pagina corrente si apre da solo (anche navigando da link o `EntityNavigatorService`).
- Gruppo chiuso che contiene la pagina corrente: indicatore sull'intestazione.
- Intestazioni accessibili: `<button>` con `aria-expanded`, usabili da tastiera.

## Non obiettivi

Menu a sole icone, versione mobile, ricerca nel menu (passi successivi della revisione).

## Struttura

```
Dashboard
Mappa
Patrimonio          (aperto al primo accesso)
  Immobili, Complessi, Impianti, Contratti immobiliari, Atti
Utenze e forniture  (aperto al primo accesso)
  Utenze, Contratti di fornitura, Convenzioni CONSIP, Fatture, Soggetti terzi
Bilancio            (chiuso al primo accesso)
  Capitoli di spesa, Impegni, Fabbisogno
Impostazioni        (chiuso al primo accesso)
  [Anagrafiche] Tipologie immobili, Funzioni immobili, Tipologie uso contatore, Tipi di atto, Destinazioni di spesa
  [Sistema] Utenti e ruoli, Log attività, Backup e manutenzione, Import fatture, Contabilità (solo Admin), Branding
---
Guida
```

Sottotitoli di Impostazioni solo visivi, non collassabili.

## Approcci

- **Estendere il componente attuale (scelto)**: modello a gruppi al posto di `groupLabel`/`submenu`, stato aperto in un piccolo service; mantiene lo stile esistente.
- `mat-expansion-panel` / `mat-tree`: scartati, impongono un aspetto Material da sovrascrivere.

## Decisioni lasciate al builder

- Chiave `localStorage` (proposta `utenzepa-sidebar-groups`), forma dell'indicatore, durata dell'animazione (breve, rispettando `prefers-reduced-motion`).
- Solo token colore esistenti (`--app-*`).
- Aggiornare la guida operatori dove descrive il menu, con data in testa.
