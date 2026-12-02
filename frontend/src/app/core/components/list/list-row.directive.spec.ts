import {Component} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {ListRowDirective} from './list-row.directive';

@Component({
  standalone: true,
  imports: [ListRowDirective],
  template: `<table><tbody><tr (appListRow)="opened = opened + 1"><td>Riga</td><td><button type="button">⋮</button></td></tr></tbody></table>`,
})
class HostComponent {
  opened = 0;
}

describe('ListRowDirective', () => {
  it('opens on row click and Enter, not from controls inside the row', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const row = fixture.nativeElement.querySelector('tr') as HTMLElement;
    (row.querySelector('td') as HTMLElement).click();
    expect(fixture.componentInstance.opened).toBe(1);
    (row.querySelector('button') as HTMLElement).click();
    expect(fixture.componentInstance.opened).toBe(1);
    row.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
    expect(fixture.componentInstance.opened).toBe(2);
    expect(row.getAttribute('tabindex')).toBe('0');
  });
});
