import { MigrationInterface, QueryRunner } from 'typeorm';

// Impostazione dell'ente: da quando i dati sono completi (avvio di
// UtenzePA). Le anomalie su fatture, liquidazioni e letture ignorano i dati
// precedenti. null = nessun limite.
export class DataCompleteFrom1798000000000 implements MigrationInterface {
  name = 'DataCompleteFrom1798000000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `app_settings` ADD `data_complete_from` date NULL');
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE `app_settings` DROP COLUMN `data_complete_from`');
  }
}
