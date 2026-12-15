import { MigrationInterface, QueryRunner } from 'typeorm';

// Un POD/PDR/numero di linea su una sola utenza non cancellata (v1.72.0):
// indice unico funzionale (NULL per le cancellate, quindi non conflittuali;
// maiuscole e spazi ai bordi non contano). Il controllo del service dà il
// messaggio; l'indice chiude la corsa tra due salvataggi e le scritture
// fuori dal service. Gestito a mano: `@Index(..., { synchronize: false })`
// sull'entity.
export class UtilityCodeUnique1797900000000 implements MigrationInterface {
  name = 'UtilityCodeUnique1797900000000';

  public async up(q: QueryRunner): Promise<void> {
    const dup = await q.query(
      'SELECT UPPER(TRIM(utility_id)) AS code, GROUP_CONCAT(id ORDER BY id) AS ids FROM utilities WHERE deleted = 0 GROUP BY UPPER(TRIM(utility_id)) HAVING COUNT(*) > 1',
    );
    if (dup.length) {
      throw new Error(
        `Utenze con lo stesso codice (POD/PDR/numero di linea): ${JSON.stringify(dup)}. Correggere prima di aggiornare.`,
      );
    }
    await q.query(
      'CREATE UNIQUE INDEX `UQ_utilities_code` ON `utilities` ((CASE WHEN `deleted` = 0 THEN UPPER(TRIM(`utility_id`)) END))',
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX `UQ_utilities_code` ON `utilities`');
  }
}
