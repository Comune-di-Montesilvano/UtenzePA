import type { CommitmentReconcileService } from '@apis/budget-commitments/commitment-reconcile.service';
import type { ChapterDerivationService } from '@apis/spending-destinations/chapter-derivation.service';
import type { ForecastService } from './forecast.service';

// Agganci del ricalcolo (fuori dal modulo: @nestjs/schedule è solo ESM e jest
// non lo carica). Dopo ogni riconciliazione degli impegni (fatture, impegni,
// import della contabilità e della PEC: rimanenze e quote cambiano) e dopo un
// cambio dei capitoli ricavati dalla destinazione (anche utenze senza contratto).
export function wireForecastRefresh(
  forecast: Pick<ForecastService, 'requestRefresh'>,
  reconcile: Pick<CommitmentReconcileService, 'onReconciled'>,
  chapterDerivation?: Pick<ChapterDerivationService, 'onChaptersChanged'>,
): void {
  reconcile.onReconciled(() => forecast.requestRefresh());
  chapterDerivation?.onChaptersChanged(() => forecast.requestRefresh());
}
