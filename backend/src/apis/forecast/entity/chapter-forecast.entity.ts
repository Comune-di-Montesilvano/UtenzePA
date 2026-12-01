import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { BudgetChapter } from '@apis/budget-chapters/entity/budgetChapter.entity';

// Cache del fabbisogno per tipo: una riga per capitolo (null = utenze senza
// capitolo), tipo del tab ed esercizio, sostituite in blocco a ogni calcolo.
// Le segnalazioni leggono da qui. Impegni e stanziamenti si leggono al momento.
@Entity('chapter_forecasts')
@Index('IDX_chapter_forecasts_year_type', ['fiscal_year', 'hard_type'])
export class ChapterForecast {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', nullable: true })
  budget_chapter_id_fk: number | null;

  // Tipo del tab: hard_type o MIXED.
  @Column({ type: 'varchar', length: 10 })
  hard_type: string;

  @Column({ type: 'int' })
  fiscal_year: number;

  @Column({ type: 'int' })
  utilities: number;

  @Column({ type: 'decimal', precision: 14, scale: 2 })
  billed: number;

  @Column({ type: 'decimal', precision: 14, scale: 2 })
  expected: number;

  @Column({ type: 'decimal', precision: 5, scale: 4 })
  coverage: number;

  // Parte canoni (già dentro billed/expected): fatture senza righe su utenze.
  @Column({ type: 'decimal', precision: 14, scale: 2, default: 0 })
  fee_billed: number;

  @Column({ type: 'decimal', precision: 14, scale: 2, default: 0 })
  fee_expected: number;

  // Capitolo con canone: i suoi impegni non si propongono da ridurre.
  @Column({ type: 'tinyint', default: 0 })
  has_fee: number;

  @Column({ type: 'timestamp' })
  computed_at: Date;

  @ManyToOne(() => BudgetChapter, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'budget_chapter_id_fk',
    foreignKeyConstraintName: 'FK_chapter_forecasts_chapter',
  })
  chapter: BudgetChapter | null;
}
