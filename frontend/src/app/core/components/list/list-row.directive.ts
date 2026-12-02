import {Directive, EventEmitter, HostBinding, HostListener, Input, Output} from '@angular/core';

// Riga di un elenco cliccabile: clic o Invio aprono la scheda; Ctrl/Cmd+clic
// e clic centrale la aprono in una nuova scheda del browser (link con
// ?selectedId=). I clic dentro controlli della riga (menu ⋮, link, pulsanti)
// non aprono la scheda.
@Directive({
  selector: 'tr[appListRow]',
  standalone: true,
})
export class ListRowDirective {
  // URL della scheda per la nuova scheda del browser (null = solo apertura qui).
  @Input() appListRowLink: string | null = null;
  @Input() @HostBinding('class.last-opened') appListRowLastOpened = false;
  @Output() appListRow = new EventEmitter<void>();

  @HostBinding('attr.tabindex') readonly tabindex = 0;
  @HostBinding('class.clickable-row') readonly clickable = true;

  @HostListener('click', ['$event'])
  onClick(e: MouseEvent): void {
    if (this.fromControl(e)) return;
    if ((e.ctrlKey || e.metaKey) && this.appListRowLink) {
      window.open(this.appListRowLink, '_blank', 'noopener');
      return;
    }
    this.appListRow.emit();
  }

  @HostListener('auxclick', ['$event'])
  onAuxClick(e: MouseEvent): void {
    if (e.button !== 1 || !this.appListRowLink || this.fromControl(e)) return;
    e.preventDefault();
    window.open(this.appListRowLink, '_blank', 'noopener');
  }

  @HostListener('keydown.enter', ['$event'])
  onEnter(e: Event): void {
    if (e.target === e.currentTarget) this.appListRow.emit();
  }

  private fromControl(e: Event): boolean {
    const target = e.target as HTMLElement | null;
    const row = e.currentTarget as HTMLElement;
    const control = target?.closest('button, a, input, select, textarea, [role="menuitem"]');
    return !!control && row.contains(control);
  }
}
