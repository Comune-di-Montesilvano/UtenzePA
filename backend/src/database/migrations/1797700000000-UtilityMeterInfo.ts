import { MigrationInterface, QueryRunner } from 'typeorm';

// Dati del contatore: classe (solo gas, G4…G1000, pesa sulla quota fissa di
// distribuzione) e tipo di lettura (teleletto o manuale, tutti i tipi tranne
// Internet). Il secondo alimenta l'anomalia «telelettura ferma».
export class UtilityMeterInfo1797700000000 implements MigrationInterface {
  name = 'UtilityMeterInfo1797700000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE `utilities` ADD `meter_class` enum ('G4', 'G6', 'G10', 'G16', 'G25', 'G40', 'G65', 'G100', 'G160', 'G250', 'G400', 'G650', 'G1000') NULL",
    );
    await q.query(
      "ALTER TABLE `utilities` ADD `meter_reading_mode` enum ('REMOTE', 'MANUAL') NULL",
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `utilities` DROP COLUMN `meter_reading_mode`');
    await q.query('ALTER TABLE `utilities` DROP COLUMN `meter_class`');
  }
}
