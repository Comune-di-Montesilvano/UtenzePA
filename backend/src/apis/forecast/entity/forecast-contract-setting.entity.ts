import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Contract } from '@apis/contracts/entity/contract.entity';

// Parametri del fabbisogno per contratto di fornitura: aumento delle bollette
// per l'anno dopo, canone annuo a mano (null = dalle fatture, 0 = finito) e
// aumento del canone; escluso = fuori dal fabbisogno (impegni gestiti a mano).
// Riga assente = valori calcolati.
@Entity('forecast_contract_settings')
@Unique('UQ_forecast_contract_settings_contract', ['contract_id_fk'])
export class ForecastContractSetting {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  contract_id_fk: number;

  @Column({ type: 'decimal', precision: 6, scale: 2, nullable: true })
  usage_increase_pct: number | null;

  @Column({ type: 'decimal', precision: 14, scale: 2, nullable: true })
  fee_annual: number | null;

  @Column({ type: 'decimal', precision: 6, scale: 2, nullable: true })
  fee_increase_pct: number | null;

  @Column({ type: 'boolean', default: false })
  excluded: boolean;

  @Column({ type: 'int', nullable: true })
  updated_by_user_id: number | null;

  @UpdateDateColumn({ type: 'timestamp' })
  update_date: Date;

  @ManyToOne(() => Contract, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'contract_id_fk',
    foreignKeyConstraintName: 'FK_forecast_contract_settings_contract',
  })
  contract: Contract;
}
