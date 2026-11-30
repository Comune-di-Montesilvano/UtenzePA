import { Column, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

// Impostazioni del fabbisogno per tipo di utenza: costo unitario tutto
// incluso a mano (sostituisce quello proposto per tutte le utenze del tipo)
// e aumento percentuale per l'anno dopo. Riga assente = valori proposti.
@Entity('forecast_settings')
@Unique('UQ_forecast_settings_type', ['hard_type'])
export class ForecastSetting {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 10 })
  hard_type: string;

  @Column({ type: 'decimal', precision: 12, scale: 6, nullable: true })
  unit_price: number | null;

  @Column({ type: 'decimal', precision: 6, scale: 2, nullable: true })
  increase_pct: number | null;

  @Column({ type: 'int', nullable: true })
  updated_by_user_id: number | null;

  @UpdateDateColumn({ type: 'timestamp' })
  update_date: Date;
}
