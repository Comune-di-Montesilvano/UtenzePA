import { MigrationInterface, QueryRunner } from 'typeorm';

const TYPES =
  "'THERMAL', 'ELEVATOR', 'FIRE_PROTECTION', 'PHOTOVOLTAIC', 'PUBLIC_LIGHTING', 'TRAFFIC_LIGHT', " +
  "'LIFTING_PUMP', 'FOUNTAIN', 'ELECTRICAL_CABIN', 'WATER_KIOSK', 'VIDEO_SURVEILLANCE', 'BIKE_STATION', " +
  "'POWER_POINT', 'WATER_POINT', 'SEWAGE', 'IRRIGATION', 'POWERED_STREET_FURNITURE', 'COMPACTOR', 'STORMWATER', " +
  "'ELECTRICAL_SYSTEM'";

// Impianto di allarme: nuovo tipo, senza dati tecnici propri.
export class AlarmSystemPlant1797800000000 implements MigrationInterface {
  name = 'AlarmSystemPlant1797800000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE \`plants\` MODIFY \`type\` enum (${TYPES}, 'ALARM_SYSTEM') NOT NULL`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    // Impianti con collegamenti, verifiche e allegati: non si buttano in silenzio.
    const [{ n }] = await q.query(
      "SELECT COUNT(*) AS n FROM `plants` WHERE `type` = 'ALARM_SYSTEM'",
    );
    if (Number(n) > 0) {
      throw new Error(
        `Impossibile annullare: ${n} impianti di allarme presenti. Cambiarne il tipo o eliminarli prima a mano.`,
      );
    }
    await q.query(`ALTER TABLE \`plants\` MODIFY \`type\` enum (${TYPES}) NOT NULL`);
  }
}
