import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { BudgetChapter } from '@apis/budget-chapters/entity/budgetChapter.entity';

// Impostazioni del fabbisogno per capitolo: canone annuo a mano (null = dalle
// fatture degli ultimi 365 giorni) e aumento del canone per l'anno dopo.
// Riga assente = valori calcolati.
@Entity('forecast_chapter_settings')
@Unique('UQ_forecast_chapter_settings_chapter', ['budget_chapter_id_fk'])
export class ForecastChapterSetting {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  budget_chapter_id_fk: number;

  @Column({ type: 'decimal', precision: 14, scale: 2, nullable: true })
  fee_annual: number | null;

  @Column({ type: 'decimal', precision: 6, scale: 2, nullable: true })
  fee_increase_pct: number | null;

  @Column({ type: 'int', nullable: true })
  updated_by_user_id: number | null;

  @UpdateDateColumn({ type: 'timestamp' })
  update_date: Date;

  @ManyToOne(() => BudgetChapter, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'budget_chapter_id_fk',
    foreignKeyConstraintName: 'FK_forecast_chapter_settings_chapter',
  })
  chapter: BudgetChapter;
}
