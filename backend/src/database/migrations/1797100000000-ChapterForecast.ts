import { MigrationInterface, QueryRunner } from 'typeorm';

// Fabbisogno per tipo di utenza (apis/forecast/): cache per capitolo, tipo ed
// esercizio (letta dalle segnalazioni) e impostazioni per tipo (costo
// unitario a mano, aumento per l'anno dopo). Il costo unitario a mano delle
// convenzioni passa al tipo: per ogni tipo quello salvato più di recente.
export class ChapterForecast1797100000000 implements MigrationInterface {
  name = 'ChapterForecast1797100000000';

  public async up(q: QueryRunner): Promise<void> {
    // Un ripristino di un backup precedente alla v1.63.0 o un avvio interrotto a
    // metà lascia le tabelle nuove già presenti senza la riga in `migrations`.
    await q.query('DROP TABLE IF EXISTS `chapter_forecasts`');
    await q.query('DROP TABLE IF EXISTS `forecast_settings`');
    await q.query(
      'CREATE TABLE `forecast_settings` (`id` int NOT NULL AUTO_INCREMENT, `hard_type` varchar(10) NOT NULL, `unit_price` decimal(12,6) NULL, `increase_pct` decimal(6,2) NULL, `updated_by_user_id` int NULL, `update_date` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX `UQ_forecast_settings_type` (`hard_type`), PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );
    await q.query(
      'CREATE TABLE `chapter_forecasts` (`id` int NOT NULL AUTO_INCREMENT, `budget_chapter_id_fk` int NULL, `hard_type` varchar(10) NOT NULL, `fiscal_year` int NOT NULL, `utilities` int NOT NULL, `billed` decimal(14,2) NOT NULL, `expected` decimal(14,2) NOT NULL, `coverage` decimal(5,4) NOT NULL, `computed_at` timestamp NOT NULL, INDEX `IDX_chapter_forecasts_year_type` (`fiscal_year`, `hard_type`), PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );
    await q.query(
      'ALTER TABLE `chapter_forecasts` ADD CONSTRAINT `FK_chapter_forecasts_chapter` FOREIGN KEY (`budget_chapter_id_fk`) REFERENCES `budget_chapters`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
    );
    const hasPrices = await q.query(
      "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'consip_agreement_prices'",
    );
    if (hasPrices.length) {
      await q.query(
        `INSERT INTO forecast_settings (hard_type, unit_price, updated_by_user_id, update_date)
         SELECT p.hard_type, p.unit_price, p.updated_by_user_id, p.update_date
           FROM consip_agreement_prices p
          WHERE NOT EXISTS (
            SELECT 1 FROM consip_agreement_prices p2
             WHERE p2.hard_type = p.hard_type
               AND (p2.update_date > p.update_date OR (p2.update_date = p.update_date AND p2.id > p.id)))`,
      );
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS `chapter_forecasts`');
    await q.query('DROP TABLE IF EXISTS `forecast_settings`');
  }
}
