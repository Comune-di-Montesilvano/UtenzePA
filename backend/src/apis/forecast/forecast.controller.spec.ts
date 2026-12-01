import { BadRequestException } from '@nestjs/common';
import { ROLES_KEY } from '@core/auth/decorators/roles.decorator';
import { ForecastController } from './forecast.controller';

describe('ForecastController', () => {
  let controller: ForecastController;
  let service: {
    summary: jest.Mock;
    typeView: jest.Mock;
    chapterUtilities: jest.Mock;
    setSetting: jest.Mock;
    setContractSetting: jest.Mock;
    setAgreementSetting: jest.Mock;
    requestRefresh: jest.Mock;
  };
  const operator = { id: 2, email: 'o', role: 'Operatore' };

  beforeEach(() => {
    service = {
      summary: jest.fn().mockResolvedValue({}),
      typeView: jest.fn().mockResolvedValue({}),
      chapterUtilities: jest.fn().mockResolvedValue([]),
      setSetting: jest.fn().mockResolvedValue({}),
      setContractSetting: jest.fn().mockResolvedValue({}),
      setAgreementSetting: jest.fn().mockResolvedValue({}),
      requestRefresh: jest.fn(),
    };
    controller = new ForecastController(service as never);
  });

  it('tipo non valido: 400 senza calcolo', () => {
    const invalid = new BadRequestException('Tipo di utenza non valido.');
    expect(() => controller.type('FOO')).toThrow(invalid);
    expect(() =>
      controller.setSetting('MIXED', { unit_price: 1, increase_pct: null }, operator),
    ).toThrow(invalid);
    expect(service.typeView).not.toHaveBeenCalled();
    expect(service.setSetting).not.toHaveBeenCalled();
  });

  it('tipo valido e Misti in lettura', async () => {
    await controller.type('LIGHT');
    await controller.type('MIXED');
    expect(service.typeView).toHaveBeenCalledWith('LIGHT');
    expect(service.typeView).toHaveBeenLastCalledWith('MIXED');
  });

  it('PUT: impostazioni con id dell’utente', async () => {
    await controller.setSetting('INTERNET', { unit_price: 25, increase_pct: 3 }, operator);
    expect(service.setSetting).toHaveBeenCalledWith(
      'INTERNET',
      { unit_price: 25, increase_pct: 3 },
      2,
    );
  });

  it('PUT e ricalcolo richiedono Admin o Operatore, letture no', () => {
    const roles = (name: keyof ForecastController) =>
      Reflect.getMetadata(ROLES_KEY, ForecastController.prototype[name]) as string[] | undefined;
    expect(roles('setSetting')).toEqual(['Admin', 'Operatore']);
    expect(roles('setContractSetting')).toEqual(['Admin', 'Operatore']);
    expect(roles('setAgreementSetting')).toEqual(['Admin', 'Operatore']);
    expect(roles('recalc')).toEqual(['Admin', 'Operatore']);
    expect(roles('summary')).toBeUndefined();
    expect(roles('type')).toBeUndefined();
  });

  it('PUT del contratto: parametri con id dell’utente e vista del tipo', async () => {
    const values = {
      usage_increase_pct: null,
      fee_annual: 700000,
      fee_increase_pct: 35,
      excluded: false,
    };
    await controller.setContractSetting(10, 'LIGHT', values, operator);
    expect(service.setContractSetting).toHaveBeenCalledWith(10, values, 2, 'LIGHT');
  });

  it('PUT della convenzione: prezzi con id dell’utente', async () => {
    const values = { price_current: 0.3, price_next: 0.4, usage_increase_pct: null };
    await controller.setAgreementSetting(57, 'LIGHT', values, operator);
    expect(service.setAgreementSetting).toHaveBeenCalledWith(57, values, 2, 'LIGHT');
  });

  it('PUT di contratto e convenzione: tipo non valido = 400', () => {
    const values = {
      usage_increase_pct: 3,
      fee_annual: null,
      fee_increase_pct: null,
      excluded: false,
    };
    expect(() => controller.setContractSetting(10, 'FOO', values, operator)).toThrow(
      BadRequestException,
    );
    expect(service.setContractSetting).not.toHaveBeenCalled();
  });

  it('ricalcolo: in coda, risponde subito', () => {
    expect(controller.recalc()).toEqual({ queued: true });
    expect(service.requestRefresh).toHaveBeenCalled();
  });
});
