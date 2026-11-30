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
    setChapterSetting: jest.Mock;
    requestRefresh: jest.Mock;
  };
  const operator = { id: 2, email: 'o', role: 'Operatore' };

  beforeEach(() => {
    service = {
      summary: jest.fn().mockResolvedValue({}),
      typeView: jest.fn().mockResolvedValue({}),
      chapterUtilities: jest.fn().mockResolvedValue([]),
      setSetting: jest.fn().mockResolvedValue({}),
      setChapterSetting: jest.fn().mockResolvedValue({}),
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
    expect(roles('setChapterSetting')).toEqual(['Admin', 'Operatore']);
    expect(roles('recalc')).toEqual(['Admin', 'Operatore']);
    expect(roles('summary')).toBeUndefined();
    expect(roles('type')).toBeUndefined();
  });

  it('PUT del capitolo: canone e aumento con id dell’utente', async () => {
    await controller.setChapterSetting(258, { fee_annual: 700000, fee_increase_pct: 35 }, operator);
    expect(service.setChapterSetting).toHaveBeenCalledWith(
      258,
      { fee_annual: 700000, fee_increase_pct: 35 },
      2,
    );
  });

  it('ricalcolo: in coda, risponde subito', () => {
    expect(controller.recalc()).toEqual({ queued: true });
    expect(service.requestRefresh).toHaveBeenCalled();
  });
});
