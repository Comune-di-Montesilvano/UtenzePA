import {ChangeDetectionStrategy, Component, Input} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {HardType, HardTypeDescription, HardTypeMatIcon} from '../../pages/utility-types/enum/hard-type.enum';

// Tipo utenza (acqua, luce, gas, internet) col colore del tipo (--type-* in
// styles.scss). off = fornitura cessata: grigio e icona barrata.
@Component({
  selector: 'app-type-chip',
  standalone: true,
  imports: [MatIconModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <span class="type-chip" [attr.data-type]="type" [class.off]="off" [matTooltip]="tooltip">
      <mat-icon aria-hidden="true">{{ icon }}</mat-icon>{{ text }}
      @if (off) {
        <span class="cdk-visually-hidden">, cessata</span>
      }
    </span>
  `,
  styles: [`
    .type-chip {
      --type-color: var(--app-muted);
      display: inline-flex; align-items: center; gap: 4px;
      border-radius: 999px; padding: 1px 8px;
      font-size: 0.72rem; font-weight: 500; line-height: 1.3; white-space: nowrap;
      color: var(--type-color);
      background: color-mix(in srgb, var(--type-color) 14%, transparent);
    }
    .type-chip[data-type='WATER'] { --type-color: var(--type-water); }
    .type-chip[data-type='LIGHT'] { --type-color: var(--type-light); }
    .type-chip[data-type='GAS'] { --type-color: var(--type-gas); }
    .type-chip[data-type='INTERNET'] { --type-color: var(--type-internet); }
    .mat-icon { position: relative; overflow: visible; font-size: 14px; width: 14px; height: 14px; }
    .type-chip.off { --type-color: var(--app-muted); opacity: 0.75; }
    .type-chip.off .mat-icon::after {
      content: ''; position: absolute; left: -1px; right: -1px; top: 50%;
      height: 1.5px; background: currentColor; transform: rotate(-45deg);
    }
  `],
})
export class TypeChipComponent {
  @Input() type: HardType | string | null | undefined = null;
  @Input() label = '';
  @Input() off = false;

  // Nomi dei tipi scritti a mano («acqua», «Connettività»): iniziale maiuscola ovunque.
  get text(): string {
    return this.label ? this.label.charAt(0).toUpperCase() + this.label.slice(1) : '';
  }

  get icon(): string {
    return HardTypeMatIcon[this.type as HardType] ?? 'category';
  }

  get tooltip(): string {
    const kind = HardTypeDescription[this.type as HardType] ?? '';
    return this.off ? `${kind} · fornitura cessata` : kind;
  }
}
