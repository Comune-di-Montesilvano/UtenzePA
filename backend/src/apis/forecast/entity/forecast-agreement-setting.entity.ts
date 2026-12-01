import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { ConsipAgreement } from '@apis/consip-agreement/entity/consip-agreement.entity';

// Parametri del fabbisogno per convenzione: prezzo dell'energia oggi e l'anno
// dopo (insieme o nessuno: l'anno dopo cambia di unità × differenza) e aumento
// delle bollette dei suoi contratti. Riga assente = nessun parametro.
@Entity('forecast_agreement_settings')
@Unique('UQ_forecast_agreement_settings_agreement', ['agreement_id_fk'])
export class ForecastAgreementSetting {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  agreement_id_fk: number;

  @Column({ type: 'decimal', precision: 12, scale: 6, nullable: true })
  price_current: number | null;

  @Column({ type: 'decimal', precision: 12, scale: 6, nullable: true })
  price_next: number | null;

  @Column({ type: 'decimal', precision: 6, scale: 2, nullable: true })
  usage_increase_pct: number | null;

  @Column({ type: 'int', nullable: true })
  updated_by_user_id: number | null;

  @UpdateDateColumn({ type: 'timestamp' })
  update_date: Date;

  @ManyToOne(() => ConsipAgreement, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'agreement_id_fk',
    foreignKeyConstraintName: 'FK_forecast_agreement_settings_agreement',
  })
  agreement: ConsipAgreement;
}
