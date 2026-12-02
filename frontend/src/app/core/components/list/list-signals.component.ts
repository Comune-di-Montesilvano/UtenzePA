import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, OnChanges, Output, SimpleChanges} from '@angular/core';
import {ActivatedRoute} from '@angular/router';
import {MatButtonModule} from '@angular/material/button';
import {MatMenuModule} from '@angular/material/menu';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatIconModule} from '@angular/material/icon';
import {Anomalies, AnomaliesService} from '../../services/anomalies.service';

// Una segnalazione dell'elenco: un'anomalia della dashboard e come ricavare
// gli id dei record dell'elenco dai suoi elementi (default: item.id).
export interface SignalDef {
  key: keyof Anomalies;
  label: string;
  ids?: (items: any[]) => number[];
  // Identità della segnalazione quando più voci leggono la stessa anomalia (default: key).
  id?: string;
}

const signalId = (def: SignalDef): string => def.id ?? def.key;

export interface ActiveSignal {
  key: string;
  label: string;
  ids: Set<number>;
}

interface Row {
  id: string;
  def: SignalDef;
  count: number;
  ids: Set<number>;
}

// Pulsante "Segnalazioni (N)" nella barra dei filtri, con le anomalie in un
// menu. Un clic su una voce filtra l'elenco sui record di quell'anomalia (selected).
@Component({
  selector: 'app-list-signals',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    @if (withRecords.length) {
      <button mat-stroked-button type="button" class="ls-btn" [matMenuTriggerFor]="menu"
              matTooltip="Segnalazioni" [attr.aria-label]="'Segnalazioni: ' + withRecords.length">
        <mat-icon>report</mat-icon><span class="ls-count">{{ withRecords.length }}</span>
      </button>
      <mat-menu #menu="matMenu" class="ls-menu">
        @for (r of withRecords; track r.id) {
          <button mat-menu-item type="button" [class.ls-active]="r.id === activeKey" (click)="pick(r)">
            <span class="ls-row"><span>{{ r.def.label }}</span><span class="ls-count">{{ r.count }}</span></span>
          </button>
        }
      </mat-menu>
    }
  `,
  styles: [`
    :host { display: contents; }
    .ls-btn { min-width: 0; padding: 0 12px; color: var(--tone-warn-fg); border-color: color-mix(in srgb, var(--tone-warn-fg) 45%, transparent);
      background: var(--tone-warn-bg); }
    .ls-count { display: inline-block; min-width: 20px; margin-left: 4px; padding: 0 6px; border-radius: 10px;
      background: var(--tone-warn-fg); color: var(--tone-warn-bg); font-size: 0.75rem; line-height: 20px; text-align: center; }
    .ls-row { display: flex; justify-content: space-between; align-items: center; gap: 16px; width: 100%; }
    .ls-active { font-weight: 600; background: var(--tone-warn-bg); }
  `],
})
export class ListSignalsComponent implements OnChanges {
  @Input({required: true}) signals: SignalDef[] = [];
  // Cambia dopo ogni salvataggio: le anomalie si ricalcolano.
  @Input() reloadToken: unknown = 0;
  @Input() activeKey: string | null = null;
  @Output() selected = new EventEmitter<ActiveSignal>();

  private service = inject(AnomaliesService);
  withRecords: Row[] = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['reloadToken'] || changes['signals']) this.load();
  }

  pick(r: Row): void {
    this.selected.emit({key: r.id, label: r.def.label, ids: r.ids});
  }

  private routeKey: string | null = inject(ActivatedRoute, {optional: true})?.snapshot.queryParamMap.get('signal') ?? null;

  private load(): void {
    this.service.get().subscribe({
      next: data => {
        this.withRecords = this.signals
          .map(def => {
            const items = (data[def.key]?.items ?? []) as any[];
            const ids = new Set<number>((def.ids ? def.ids(items) : items.map(i => i.id)).filter((id: unknown): id is number => id != null));
            return {id: signalId(def), def, count: ids.size, ids};
          })
          .filter(r => r.count > 0);
        // Segnalazione attiva: id aggiornati dopo un salvataggio.
        // Se non ha più record (tutti sistemati) l'elenco filtrato resta vuoto.
        // Link dalla dashboard (?signal=<chiave>): vale solo al primo caricamento.
        const key = this.activeKey ?? this.routeKey;
        this.routeKey = null;
        if (key) {
          const active = this.withRecords.find(r => r.id === key);
          const def = this.signals.find(d => signalId(d) === key);
          if (active) this.pick(active);
          else if (def) this.selected.emit({key: signalId(def), label: def.label, ids: new Set()});
        }
      },
      error: err => console.error('Errore nel caricamento delle segnalazioni:', err),
    });
  }
}
