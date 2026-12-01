import { agreementStatus, recommendations, AgreementDates } from './agreement-status';

const TODAY = '2026-12-01';

describe('agreementStatus', () => {
  it('attivazione futura = in arrivo', () => {
    expect(
      agreementStatus({ activation_date: '2027-01-29', expiration_date: '2028-01-28' }, TODAY),
    ).toBe('UPCOMING');
  });

  it('tra attivazione e scadenza (estremi compresi) = attiva', () => {
    expect(
      agreementStatus({ activation_date: '2025-12-31', expiration_date: '2027-01-28' }, TODAY),
    ).toBe('ACTIVE');
    expect(agreementStatus({ activation_date: TODAY, expiration_date: TODAY }, TODAY)).toBe(
      'ACTIVE',
    );
  });

  it('scadenza passata = scaduta', () => {
    expect(
      agreementStatus({ activation_date: '2025-01-27', expiration_date: '2026-01-27' }, TODAY),
    ).toBe('EXPIRED');
  });

  it('senza attivazione conta solo la scadenza; senza date = sconosciuto', () => {
    expect(agreementStatus({ activation_date: null, expiration_date: '2027-10-07' }, TODAY)).toBe(
      'ACTIVE',
    );
    expect(agreementStatus({ activation_date: null, expiration_date: null }, TODAY)).toBe(
      'UNKNOWN',
    );
    expect(agreementStatus({ activation_date: '2026-10-07', expiration_date: null }, TODAY)).toBe(
      'ACTIVE',
    );
  });

  it('scaduta con contratti ancora in corso = scaduta in uso', () => {
    const dates = { activation_date: '2025-01-27', expiration_date: '2026-01-27' };
    expect(agreementStatus(dates, TODAY, 2)).toBe('EXPIRED_IN_USE');
    expect(agreementStatus(dates, TODAY, 0)).toBe('EXPIRED');
    // I contratti in corso non cambiano lo stato di una convenzione attiva.
    expect(
      agreementStatus({ activation_date: null, expiration_date: '2027-10-07' }, TODAY, 3),
    ).toBe('ACTIVE');
  });

  it('accetta Date (colonne date di TypeORM) come giorno locale', () => {
    expect(
      agreementStatus(
        { activation_date: new Date(2026, 11, 1), expiration_date: new Date(2026, 11, 1) },
        TODAY,
      ),
    ).toBe('ACTIVE');
  });
});

describe('recommendations', () => {
  const a = (
    id: number,
    kind: string | null,
    activation: string | null,
    expiration: string | null,
    safeguard = false,
  ): AgreementDates & { id: number; name: string; kind: string | null; safeguard: boolean } => ({
    id,
    name: `Conv ${id}`,
    kind,
    activation_date: activation,
    expiration_date: expiration,
    safeguard,
  });

  it('per tipo: attiva che scade più tardi, poi la prossima in arrivo; salvaguardia e senza tipo esclusi', () => {
    const list = [
      a(1, 'LIGHT', '2025-01-27', '2026-01-27'),
      a(2, 'LIGHT', '2025-12-31', '2027-01-28'),
      a(3, 'LIGHT', '2027-01-29', '2028-01-28'),
      a(4, 'LIGHT', null, '2030-01-01', true),
      a(5, 'GAS', '2026-10-07', '2027-10-07'),
      a(6, null, null, '2030-01-01'),
      a(7, 'MOBILE', null, '2026-05-16'),
    ];
    expect(recommendations(list, TODAY)).toEqual([
      {
        kind: 'LIGHT',
        current: {
          id: 2,
          name: 'Conv 2',
          activation_date: '2025-12-31',
          expiration_date: '2027-01-28',
        },
        next: {
          id: 3,
          name: 'Conv 3',
          activation_date: '2027-01-29',
          expiration_date: '2028-01-28',
        },
      },
      {
        kind: 'GAS',
        current: {
          id: 5,
          name: 'Conv 5',
          activation_date: '2026-10-07',
          expiration_date: '2027-10-07',
        },
        next: null,
      },
      { kind: 'MOBILE', current: null, next: null },
    ]);
  });

  it('tra le attive, una senza scadenza viene dopo quelle con la scadenza', () => {
    const r = recommendations(
      [a(1, 'GAS', '2026-01-01', null), a(2, 'GAS', '2026-10-07', '2027-10-07')],
      TODAY,
    );
    expect(r[0].current?.id).toBe(2);
  });

  it('tra due in arrivo vale quella che si attiva prima', () => {
    const r = recommendations(
      [a(1, 'GAS', '2027-05-01', '2028-05-01'), a(2, 'GAS', '2027-02-01', '2028-02-01')],
      TODAY,
    );
    expect(r[0].next?.id).toBe(2);
  });
});
