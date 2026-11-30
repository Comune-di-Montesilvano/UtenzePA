import {CONSIP_AGREEMENT_SIGNALS} from './consip-agreement-filters';

describe('CONSIP_AGREEMENT_SIGNALS', () => {
  it('nessuna segnalazione del fabbisogno: ora è per tipo di utenza, sui capitoli', () => {
    expect(CONSIP_AGREEMENT_SIGNALS.map(s => s.key)).not.toContain('chapters_commitments_short');
    expect(CONSIP_AGREEMENT_SIGNALS).toEqual([]);
  });
});
