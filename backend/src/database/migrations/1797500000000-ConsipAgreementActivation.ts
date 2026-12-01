import { MigrationInterface, QueryRunner } from 'typeorm';

// Convenzioni CONSIP: data di attivazione (da quando si può aderire) e tipo di
// fornitura, per lo stato Attiva / In arrivo / Scaduta e la convenzione a cui
// aderire per un'utenza nuova.
export class ConsipAgreementActivation1797500000000 implements MigrationInterface {
  name = 'ConsipAgreementActivation1797500000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `consip_agreement` ADD `activation_date` date NULL');
    await q.query('ALTER TABLE `consip_agreement` ADD `supply_kind` varchar(20) NULL');
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `consip_agreement` DROP COLUMN `supply_kind`');
    await q.query('ALTER TABLE `consip_agreement` DROP COLUMN `activation_date`');
  }
}
