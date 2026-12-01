import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateConsipAgreementDto } from './create-consip-agreement.dto';
import { UpdateConsipAgreementDto } from './update-consip-agreement.dto';

// Stesse opzioni della ValidationPipe globale di main.ts.
const errorsOf = async (cls: new () => object, body: object): Promise<string[]> =>
  (await validate(plainToInstance(cls, body), { whitelist: true, forbidNonWhitelisted: true })).map(
    (e) => e.property,
  );

// Payload della scheda (ConsipAgreement.toPayload del frontend).
const sheetPayload = {
  supplier_id: 7,
  name: 'Energia Elettrica 23 - Lotto 12',
  description: null,
  cig_master: 'B762D96E28',
  safeguard: 0,
  expiration_date: '2027-01-28',
  activation_date: '2025-12-31',
  supply_kind: 'LIGHT',
};

describe('DTO convenzione CONSIP', () => {
  it('la modifica accetta il payload della scheda con attivazione e tipo', async () => {
    expect(await errorsOf(UpdateConsipAgreementDto, sheetPayload)).toEqual([]);
  });

  it('la modifica accetta attivazione e tipo vuoti', async () => {
    expect(
      await errorsOf(UpdateConsipAgreementDto, {
        ...sheetPayload,
        activation_date: null,
        supply_kind: null,
      }),
    ).toEqual([]);
  });

  it('la modifica rifiuta un tipo di fornitura sconosciuto', async () => {
    expect(
      await errorsOf(UpdateConsipAgreementDto, { ...sheetPayload, supply_kind: 'XYZ' }),
    ).toEqual(['supply_kind']);
  });

  it('la creazione accetta il payload della scheda', async () => {
    expect(await errorsOf(CreateConsipAgreementDto, sheetPayload)).toEqual([]);
  });
});
