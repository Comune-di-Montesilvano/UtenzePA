import { MigrationInterface, QueryRunner } from 'typeorm';

// Fabbisogno con canoni (spec 2026-11-30-fabbisogno-due-anni): parametri per
// contratto (aumento bollette, canone annuo a mano, aumento del canone) e per
// convenzione (prezzo dell'energia oggi e l'anno dopo), parte canoni nella
// cache. `chapter_forecasts` è una cache riscritta a ogni calcolo: si ricrea
// invece di aggiungere colonne, così la migration riparte da capo anche dopo
// un avvio interrotto a metà (DDL MySQL = commit implicito).
export class ForecastFees1797300000000 implements MigrationInterface {
  name = 'ForecastFees1797300000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS `forecast_contract_settings`');
    await q.query('DROP TABLE IF EXISTS `forecast_agreement_settings`');
    await q.query('DROP TABLE IF EXISTS `chapter_forecasts`');
    await q.query(
      'CREATE TABLE `forecast_contract_settings` (`id` int NOT NULL AUTO_INCREMENT, `contract_id_fk` int NOT NULL, `usage_increase_pct` decimal(6,2) NULL, `fee_annual` decimal(14,2) NULL, `fee_increase_pct` decimal(6,2) NULL, `updated_by_user_id` int NULL, `update_date` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX `UQ_forecast_contract_settings_contract` (`contract_id_fk`), PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );
    await q.query(
      'ALTER TABLE `forecast_contract_settings` ADD CONSTRAINT `FK_forecast_contract_settings_contract` FOREIGN KEY (`contract_id_fk`) REFERENCES `contracts`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
    );
    await q.query(
      'CREATE TABLE `forecast_agreement_settings` (`id` int NOT NULL AUTO_INCREMENT, `agreement_id_fk` int NOT NULL, `price_current` decimal(12,6) NULL, `price_next` decimal(12,6) NULL, `usage_increase_pct` decimal(6,2) NULL, `updated_by_user_id` int NULL, `update_date` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX `UQ_forecast_agreement_settings_agreement` (`agreement_id_fk`), PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );
    await q.query(
      'ALTER TABLE `forecast_agreement_settings` ADD CONSTRAINT `FK_forecast_agreement_settings_agreement` FOREIGN KEY (`agreement_id_fk`) REFERENCES `consip_agreement`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
    );
    await q.query(
      'CREATE TABLE `chapter_forecasts` (`id` int NOT NULL AUTO_INCREMENT, `budget_chapter_id_fk` int NULL, `hard_type` varchar(10) NOT NULL, `fiscal_year` int NOT NULL, `utilities` int NOT NULL, `billed` decimal(14,2) NOT NULL, `expected` decimal(14,2) NOT NULL, `coverage` decimal(5,4) NOT NULL, `fee_billed` decimal(14,2) NOT NULL DEFAULT 0, `fee_expected` decimal(14,2) NOT NULL DEFAULT 0, `has_fee` tinyint NOT NULL DEFAULT 0, `computed_at` timestamp NOT NULL, INDEX `IDX_chapter_forecasts_year_type` (`fiscal_year`, `hard_type`), PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );
    await q.query(
      'ALTER TABLE `chapter_forecasts` ADD CONSTRAINT `FK_chapter_forecasts_chapter` FOREIGN KEY (`budget_chapter_id_fk`) REFERENCES `budget_chapters`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS `forecast_contract_settings`');
    await q.query('DROP TABLE IF EXISTS `forecast_agreement_settings`');
    await q.query('DROP TABLE IF EXISTS `chapter_forecasts`');
    await q.query(
      'CREATE TABLE `chapter_forecasts` (`id` int NOT NULL AUTO_INCREMENT, `budget_chapter_id_fk` int NULL, `hard_type` varchar(10) NOT NULL, `fiscal_year` int NOT NULL, `utilities` int NOT NULL, `billed` decimal(14,2) NOT NULL, `expected` decimal(14,2) NOT NULL, `coverage` decimal(5,4) NOT NULL, `computed_at` timestamp NOT NULL, INDEX `IDX_chapter_forecasts_year_type` (`fiscal_year`, `hard_type`), PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );
    await q.query(
      'ALTER TABLE `chapter_forecasts` ADD CONSTRAINT `FK_chapter_forecasts_chapter` FOREIGN KEY (`budget_chapter_id_fk`) REFERENCES `budget_chapters`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
    );
  }
}
