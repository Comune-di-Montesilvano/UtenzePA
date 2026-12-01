import { MigrationInterface, QueryRunner } from 'typeorm';

// Fabbisogno: contratto escluso (impegni gestiti a mano, es. illuminazione
// pubblica a canone). Le sue utenze, i suoi canoni e i capitoli alimentati
// solo da lui restano fuori dal calcolo.
export class ForecastContractExcluded1797400000000 implements MigrationInterface {
  name = 'ForecastContractExcluded1797400000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      'ALTER TABLE `forecast_contract_settings` ADD `excluded` tinyint NOT NULL DEFAULT 0',
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `forecast_contract_settings` DROP COLUMN `excluded`');
  }
}
