import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { OutageNoticeStatus } from '../enum/outage-notice-status.enum';

export interface OutageNoticePod {
  pod: string;
  utility_id: number | null;
}

// Registro degli avvisi e-distribuzione letti: solo metadati, il corpo resta
// sulla casella e si rilegge per i ritentativi e l'invio di prova.
@Entity('outage_notices')
export class OutageNotice {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Index('UQ_outage_notices_message', { unique: true })
  @Column({ type: 'varchar', length: 500 })
  message_id: string;

  @Column({ type: 'bigint' })
  uid_validity: string;

  @Column({ type: 'bigint' })
  uid: string;

  @Column({ type: 'varchar', length: 320 })
  sender: string;

  @Column({ type: 'varchar', length: 500 })
  subject: string;

  @Column({ type: 'datetime', nullable: true })
  received_at: Date | null;

  @Column({ type: 'varchar', length: 20 })
  status: OutageNoticeStatus;

  @Index('IDX_outage_notices_hash')
  @Column({ type: 'char', length: 40, nullable: true })
  content_hash: string | null;

  @Column({ type: 'json', nullable: true })
  pods: OutageNoticePod[] | null;

  @Column({ type: 'datetime', nullable: true })
  sent_at: Date | null;

  @Column({ type: 'int', nullable: true })
  recipients_count: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  error: string | null;

  @CreateDateColumn()
  create_date: Date;

  @UpdateDateColumn()
  update_date: Date;
}
