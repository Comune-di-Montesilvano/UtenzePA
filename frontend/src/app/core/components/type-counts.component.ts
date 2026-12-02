import {ChangeDetectionStrategy, Component, Input} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {HardType, HardTypeColor, HardTypeDescription, HardTypeMatIcon} from '../../pages/utility-types/enum/hard-type.enum';

interface UtilityLike {
  utilityType?: {hard_type?: string | null} | null;
}

interface TypeCount {
  type: HardType;
  count: number;
  icon: string;
  color: string;
  label: string;
}

// Utenze collegate contate per tipo contatore: icona col colore del tipo + numero.
@Component({
  selector: 'app-type-counts',
  standalone: true,
  imports: [MatIconModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    @for (c of counts; track c.type) {
      <span class="tc" [style.color]="c.color" [matTooltip]="c.label + ': ' + c.count">
        <mat-icon aria-hidden="true">{{ c.icon }}</mat-icon>{{ c.count }}
        <span class="cdk-visually-hidden">{{ c.label }}</span>
      </span>
    }
  `,
  styles: [`
    :host { display: inline-flex; gap: 8px; white-space: nowrap; }
    .tc { display: inline-flex; align-items: center; gap: 1px; font-size: 0.8rem; font-weight: 600;
      font-variant-numeric: tabular-nums; }
    .mat-icon { font-size: 16px; width: 16px; height: 16px; }
  `],
})
export class TypeCountsComponent {
  counts: TypeCount[] = [];

  @Input() set utilities(list: readonly UtilityLike[] | null | undefined) {
    this.counts = Object.values(HardType)
      .filter((t): t is HardType => typeof t === 'string')
      .map(type => ({
        type,
        count: (list ?? []).filter(u => u.utilityType?.hard_type === type).length,
        icon: HardTypeMatIcon[type],
        color: HardTypeColor[type],
        label: HardTypeDescription[type],
      }))
      .filter(c => c.count > 0);
    // Utenze arrivate senza tipo (elenchi che non lo caricano): solo il numero.
    const untyped = (list ?? []).filter(u => !u.utilityType?.hard_type).length;
    if (untyped) this.counts.push({type: 'OTHER' as HardType, count: untyped, icon: 'electric_meter', color: 'var(--app-muted)', label: 'Utenze'});
  }
}
