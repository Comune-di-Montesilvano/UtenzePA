import { QueryRunner } from 'typeorm';
import { ChapterForecast1797100000000 } from './migrations/1797100000000-ChapterForecast';
import { DropAgreementForecast1797200000000 } from './migrations/1797200000000-DropAgreementForecast';

// Fuori da migrations/: il glob delle migration caricherebbe lo spec come migration.
function fakeRunner(hasPrices = true) {
  const sql: string[] = [];
  const runner = {
    query: jest.fn(async (q: string) => {
      sql.push(q);
      if (q.includes('information_schema.TABLES')) {
        return hasPrices ? [{ 1: 1 }] : [];
      }
      return [];
    }),
  } as unknown as QueryRunner;
  return { runner, sql };
}

const indexOf = (sql: string[], re: RegExp) => sql.findIndex((q) => re.test(q));

describe('ChapterForecast & DropAgreementForecast migrations', () => {
  it('ChapterForecast.up elimina eventuali tabelle orfane prima di crearle e copia i prezzi', async () => {
    const { runner, sql } = fakeRunner(true);
    await new ChapterForecast1797100000000().up(runner);

    const dropForecasts = indexOf(sql, /^DROP TABLE IF EXISTS `chapter_forecasts`$/);
    const dropSettings = indexOf(sql, /^DROP TABLE IF EXISTS `forecast_settings`$/);
    const createSettings = indexOf(sql, /^CREATE TABLE `forecast_settings`/);
    const createForecasts = indexOf(sql, /^CREATE TABLE `chapter_forecasts`/);
    const addFk = indexOf(sql, /ADD CONSTRAINT `FK_chapter_forecasts_chapter`/);
    const insertSettings = indexOf(sql, /INSERT INTO forecast_settings/);

    expect(dropForecasts).toBe(0);
    expect(dropSettings).toBe(1);
    expect(createSettings).toBeGreaterThan(dropSettings);
    expect(createForecasts).toBeGreaterThan(createSettings);
    expect(addFk).toBeGreaterThan(createForecasts);
    expect(insertSettings).toBeGreaterThan(addFk);
  });

  it('ChapterForecast.up salta la copia prezzi se consip_agreement_prices non esiste più', async () => {
    const { runner, sql } = fakeRunner(false);
    await new ChapterForecast1797100000000().up(runner);

    expect(indexOf(sql, /INSERT INTO forecast_settings/)).toBe(-1);
  });

  it('ChapterForecast.down usa DROP TABLE IF EXISTS', async () => {
    const { runner, sql } = fakeRunner();
    await new ChapterForecast1797100000000().down(runner);

    expect(sql).toEqual([
      'DROP TABLE IF EXISTS `chapter_forecasts`',
      'DROP TABLE IF EXISTS `forecast_settings`',
    ]);
  });

  it('DropAgreementForecast.up usa DROP TABLE IF EXISTS su entrambe le tabelle', async () => {
    const { runner, sql } = fakeRunner();
    await new DropAgreementForecast1797200000000().up(runner);

    expect(sql).toEqual([
      'DROP TABLE IF EXISTS `consip_agreement_prices`',
      'DROP TABLE IF EXISTS `consip_agreement_forecasts`',
    ]);
  });
});
