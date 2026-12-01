import {describe, expect, it} from 'vitest';
import {agreementBadge, recommendationLines, SUPPLY_KIND_LABEL} from './agreement-status';

describe('agreementBadge', () => {
  it('in arrivo con la data di attivazione, attiva con la scadenza, scaduta con la data', () => {
    expect(agreementBadge('UPCOMING', '2027-01-29', '2028-01-28')).toMatchObject({
      tone: 'info', label: 'In arrivo', tooltip: 'Aderibile dal 29/01/2027 al 28/01/2028',
    });
    expect(agreementBadge('ACTIVE', null, '2027-01-28')).toMatchObject({
      tone: 'ok', label: 'Attiva', tooltip: 'Aderibile fino al 28/01/2027',
    });
    expect(agreementBadge('EXPIRED', '2025-01-27', '2026-01-27')).toMatchObject({
      tone: 'off', label: 'Scaduta', tooltip: 'Ordinativi chiusi dal 27/01/2026 (i contratti già stipulati continuano)',
    });
    expect(agreementBadge('EXPIRED_IN_USE', null, '2026-01-27', 4)).toMatchObject({
      tone: 'warn', label: 'Scaduta, contratti in corso',
      tooltip: 'Ordinativi chiusi dal 27/01/2026: 4 contratti ancora in corso fino alla loro scadenza',
    });
    expect(agreementBadge('EXPIRED_IN_USE', null, '2026-01-27', 1)?.tooltip)
      .toBe('Ordinativi chiusi dal 27/01/2026: 1 contratto ancora in corso fino alla sua scadenza');
    expect(agreementBadge('UNKNOWN', null, null)).toMatchObject({tone: 'warn', label: 'Senza date'});
    expect(agreementBadge(undefined, null, null)).toBeNull();
  });
});

describe('recommendationLines', () => {
  it('per tipo: a quale aderire e fino a quando, poi la prossima; senza attiva lo dice', () => {
    expect(recommendationLines([
      {kind: 'LIGHT',
        current: {id: 2, name: 'Energia Elettrica 23', activation_date: '2025-12-31', expiration_date: '2027-01-28'},
        next: {id: 3, name: 'Energia Elettrica 24', activation_date: '2027-01-29', expiration_date: null}},
      {kind: 'MOBILE', current: null, next: null},
    ])).toEqual([
      {kind: 'LIGHT', label: 'Luce', current: 'Energia Elettrica 23 fino al 28/01/2027', currentId: 2,
        next: 'poi Energia Elettrica 24 dal 29/01/2027', nextId: 3},
      {kind: 'MOBILE', label: 'Telefonia mobile', current: 'Nessuna convenzione attiva', currentId: null,
        next: null, nextId: null},
    ]);
  });

  it('etichette dei tipi di fornitura', () => {
    expect(SUPPLY_KIND_LABEL['INTERNET']).toBe('Connettività');
    expect(SUPPLY_KIND_LABEL['OTHER']).toBe('Altro');
  });
});
