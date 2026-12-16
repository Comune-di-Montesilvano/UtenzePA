import { MigrationInterface, QueryRunner } from 'typeorm';

// Avvisi di lavori programmati e-distribuzione (spec 2026-12-16): registro dei
// messaggi letti, stato singolo (interruttore spento, punto di ripresa) e
// destinatari. Tabelle nuove: IF NOT EXISTS / IF EXISTS perché un avvio
// interrotto a metà possa ripartire (DDL MySQL = commit implicito).
export class OutageNotices1798100000000 implements MigrationInterface {
  name = 'OutageNotices1798100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      'CREATE TABLE IF NOT EXISTS `outage_notices` (`id` int NOT NULL AUTO_INCREMENT, `message_id` varchar(500) NOT NULL, `uid_validity` bigint NOT NULL, `uid` bigint NOT NULL, `sender` varchar(320) NOT NULL, `subject` varchar(500) NOT NULL, `received_at` datetime NULL, `status` varchar(20) NOT NULL, `content_hash` char(40) NULL, `pods` json NULL, `sent_at` datetime NULL, `recipients_count` int NULL, `error` varchar(500) NULL, `create_date` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), `update_date` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX `UQ_outage_notices_message` (`message_id`), INDEX `IDX_outage_notices_hash` (`content_hash`), PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );
    await q.query(
      "CREATE TABLE IF NOT EXISTS `outage_notice_state` (`id` int NOT NULL DEFAULT '1', `enabled` tinyint NOT NULL DEFAULT 0, `uid_validity` bigint NULL, `last_uid` bigint NULL, `last_run_at` datetime NULL, `last_success_at` datetime NULL, `last_error` varchar(500) NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB",
    );
    await q.query(
      'CREATE TABLE IF NOT EXISTS `outage_notice_recipients` (`id` int NOT NULL AUTO_INCREMENT, `email` varchar(320) NOT NULL, `create_date` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX `UQ_outage_notice_recipients_email` (`email`), PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );
    await q.query('INSERT IGNORE INTO `outage_notice_state` (`id`, `enabled`) VALUES (1, 0)');
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS `outage_notice_recipients`');
    await q.query('DROP TABLE IF EXISTS `outage_notice_state`');
    await q.query('DROP TABLE IF EXISTS `outage_notices`');
  }
}
