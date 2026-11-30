import {ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ActivatedRoute, Router} from '@angular/router';
import {MatButtonModule} from '@angular/material/button';
import {MatButtonToggleModule} from '@angular/material/button-toggle';
import {MatDialog} from '@angular/material/dialog';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {forkJoin, Subscription, timer} from 'rxjs';
import {isEditorRole} from '../../core/components/entity-sheet/sheet-utils';
import {downloadXlsx} from '../../core/helpers/xlsx.helper';
import {ToastService} from '../../core/services/toast.service';
import {AuthService} from '../../services/auth.service';
import {forecastXlsx, TAB_LABEL} from './forecast.helpers';
import type {ForecastSummary, ForecastTab, TypeView} from './forecast.model';
import {ForecastService} from './forecast.service';
import {ForecastSettingsDialogComponent} from './forecast-settings-dialog.component';
import {ForecastTypeTabComponent} from './forecast-type-tab.component';

// Pagina «Fabbisogno»: per tipo di utenza, due schede: se bastano i soldi fino
// al 31/12 e se l'anno prossimo basta lo stanziato. Il calcolo è del backend
// (cache rifatta di notte e dopo ogni salvataggio che conta); qui si mostra,
// si fa ricalcolare e si esporta. Tab nel query param ?type=.
@Component({
  selector: 'app-forecast-page',
  standalone: true,
  imports: [MatButtonModule, MatButtonToggleModule, MatIconModule, MatTooltipModule, ForecastTypeTabComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="fp">
      <div class="fp-bar">
        <h1>Fabbisogno</h1>
        @if (summary) {
          <mat-button-toggle-group [value]="tab" (change)="select($event.value)" aria-label="Tipo di utenza">
            @for (t of summary.types; track t.hard_type) {
              <mat-button-toggle [value]="t.hard_type">
                {{ tabLabel[t.hard_type] }}
                @if (t.current.status === 'short' || t.next.status === 'short') {
                  <mat-icon class="fp-alert" matTooltip="Mancano soldi quest'anno o l'anno dopo">error</mat-icon>
                }
              </mat-button-toggle>
            }
          </mat-button-toggle-group>
          <span class="fp-spacer"></span>
          <span class="fp-muted">Ricalcolato {{ computedAt }}</span>
          @if (canEdit) {
            <button mat-icon-button type="button" matTooltip="Ricalcola" aria-label="Ricalcola"
                    [disabled]="recalculating" (click)="recalc()"><mat-icon>refresh</mat-icon></button>
          }
          <button mat-stroked-button type="button" [disabled]="exporting" (click)="export()">
            <mat-icon>download</mat-icon> Excel
          </button>
          @if (canEdit) {
            <button mat-stroked-button type="button" [disabled]="!view" (click)="openSettings()">
              <mat-icon>tune</mat-icon> Parametri
            </button>
          }
        }
      </div>
      @if (!summary) {
        <p class="fp-muted">{{ failed ? 'Fabbisogno non disponibile.' : 'Calcolo in corso…' }}</p>
      } @else if (view) {
        <app-forecast-type-tab [view]="view" [canEdit]="canEdit" (viewChange)="onView($event)"
                               (changed)="recalc()"></app-forecast-type-tab>
      } @else {
        <p class="fp-muted">Caricamento…</p>
      }
    </div>
  `,
  styles: [`
    .fp { padding: 1rem 1.5rem; display: flex; flex-direction: column; gap: 0.5rem; }
    .fp-bar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .fp-bar h1 { margin: 0 1rem 0 0; font-size: 1.5rem; }
    .fp-spacer { flex: 1; }
    .fp-muted { color: var(--app-text-muted); font-size: 0.875rem; }
    .fp-alert { font-size: 16px; width: 16px; height: 16px; vertical-align: text-bottom; color: var(--tone-danger-fg); }
  `],
})
export class ForecastPageComponent implements OnInit {
  private service = inject(ForecastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  private dialog = inject(MatDialog);

  readonly canEdit = isEditorRole(inject(AuthService).getCurrentUser()?.role);
  readonly tabLabel = TAB_LABEL;
  summary: ForecastSummary | null = null;
  view: TypeView | null = null;
  tab: ForecastTab | null = null;
  computedAt = '';
  failed = false;
  recalculating = false;
  exporting = false;
  private loading?: Subscription;

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.tab = (params.get('type') as ForecastTab | null) ?? this.tab;
      if (this.summary) this.loadTab();
    });
    this.loadSummary();
  }

  private loadSummary(after?: () => void): void {
    this.service.summary().subscribe({
      next: s => {
        this.summary = s;
        this.computedAt = new Date(s.computed_at).toLocaleString('it-IT', {dateStyle: 'short', timeStyle: 'short'});
        if (!this.tab || !s.types.some(t => t.hard_type === this.tab)) this.tab = s.types[0]?.hard_type ?? null;
        this.loadTab();
        after?.();
      },
      error: () => (this.failed = true),
    });
  }

  private loadTab(): void {
    const tab = this.tab;
    if (!tab) return;
    this.loading?.unsubscribe();
    this.view = null;
    this.loading = this.service.type(tab).subscribe({
      next: v => (this.view = v),
      error: () => this.toast.add({severity: 'error', summary: 'Fabbisogno non caricato', detail: ''}),
    });
  }

  select(tab: ForecastTab): void {
    void this.router.navigate([], {queryParams: {type: tab}, queryParamsHandling: 'merge'});
  }

  onView(v: TypeView): void {
    this.view = v;
    this.loadSummary();
  }

  openSettings(): void {
    const view = this.view;
    if (!view) return;
    this.dialog.open(ForecastSettingsDialogComponent, {data: {view}, width: '720px', maxWidth: '95vw', disableClose: true})
      .afterClosed().subscribe((v?: TypeView) => {
        if (!v) return;
        if (v.hard_type === this.tab) this.onView(v);
        else this.loadSummary();
      });
  }

  // Il ricalcolo è in coda nel backend: si rilegge finché cambia la data del
  // calcolo (al massimo un minuto).
  recalc(): void {
    if (this.recalculating) return;
    const before = this.summary?.computed_at;
    this.recalculating = true;
    this.service.recalc().subscribe({
      next: () => {
        const poll = timer(2000, 3000).subscribe(n => {
          this.service.summary().subscribe(s => {
            if (s.computed_at !== before || n >= 20) {
              poll.unsubscribe();
              this.recalculating = false;
              this.loadSummary();
            }
          });
        });
      },
      error: () => {
        this.recalculating = false;
        this.toast.add({severity: 'error', summary: 'Ricalcolo non avviato', detail: ''});
      },
    });
  }

  export(): void {
    const s = this.summary;
    if (!s?.types.length) return;
    this.exporting = true;
    forkJoin(s.types.map(t => this.service.type(t.hard_type))).subscribe({
      next: views => {
        this.exporting = false;
        downloadXlsx(`fabbisogno-${s.year}.xlsx`, forecastXlsx(views));
      },
      error: () => {
        this.exporting = false;
        this.toast.add({severity: 'error', summary: 'Export non riuscito', detail: ''});
      },
    });
  }
}
