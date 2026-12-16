import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// Elenco unico dei destinatari degli avvisi (sempre in Ccn).
@Entity('outage_notice_recipients')
export class OutageNoticeRecipient {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Index('UQ_outage_notice_recipients_email', { unique: true })
  @Column({ type: 'varchar', length: 320 })
  email: string;

  @CreateDateColumn()
  create_date: Date;
}
