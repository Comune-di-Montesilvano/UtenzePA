import { MigrationInterface, QueryRunner } from 'typeorm';

// Costante del contatore sulle letture (grandi forniture: ogni scatto vale k
// unità). Vuota = 1: il consumo è la differenza delle letture × costante.
export class ConsumptionMeterConstant1797600000000 implements MigrationInterface {
  name = 'ConsumptionMeterConstant1797600000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `utility_consumptions` ADD `meter_constant` decimal(12,4) NULL');
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `utility_consumptions` DROP COLUMN `meter_constant`');
  }
}
