import {COMMITMENT_SIGNALS} from './commitments-filters';

describe('COMMITMENT_SIGNALS', () => {
  it('impegni insufficienti: impegni dei capitoli segnalati, senza doppioni', () => {
    const def = COMMITMENT_SIGNALS.find(s => s.key === 'chapters_commitments_short');
    expect(def?.label).toBe('Impegni insufficienti');
    expect(def?.ids?.([
      {id: 3, commitment_ids: [10, 11]},
      {id: 4, commitment_ids: [11, 12]},
      {id: 5, commitment_ids: []},
    ])).toEqual([10, 11, 12]);
  });
});
