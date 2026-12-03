import {describe, expect, it} from 'vitest';
import {agreementBadge, compareAgreements, recommendationLines, SUPPLY_KIND_LABEL} from './agreement-status';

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

describe('compareAgreements', () => {
  it('attive, poi scadute con contratti in corso, poi le altre; a parità scadenza più lontana', () => {
    const list = [
      {id: 1, status: 'EXPIRED' as const, expiration_date: '2026-06-30'},
      {id: 2, status: 'ACTIVE' as const, expiration_date: '2027-01-28'},
      {id: 3, status: 'EXPIRED_IN_USE' as const, expiration_date: '2025-12-31'},
      {id: 4, status: 'ACTIVE' as const, expiration_date: '2027-06-30'},
      {id: 5, status: 'EXPIRED' as const, expiration_date: '2026-11-30'},
      {id: 6, status: 'UPCOMING' as const, expiration_date: '2028-01-28'},
    ];
    expect([...list].sort(compareAgreements).map(a => a.id)).toEqual([4, 2, 3, 6, 5, 1]);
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
      {kind: 'LIGHT', label: 'Luce', currentName: 'Energia Elettrica 23', currentId: 2,
        nextName: 'Energia Elettrica 24', nextId: 3,
        tooltip: 'Energia Elettrica 23: aderibile fino al 28/01/2027; poi Energia Elettrica 24 dal 29/01/2027'},
      {kind: 'MOBILE', label: 'Telefonia mobile', currentName: null, currentId: null,
        nextName: null, nextId: null, tooltip: 'Nessuna convenzione attiva'},
    ]);
  });

  it('etichette dei tipi di fornitura', () => {
    expect(SUPPLY_KIND_LABEL['INTERNET']).toBe('Connettività');
    expect(SUPPLY_KIND_LABEL['OTHER']).toBe('Altro');
  });
});
