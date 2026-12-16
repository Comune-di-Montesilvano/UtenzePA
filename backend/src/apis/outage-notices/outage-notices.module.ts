import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CronJob } from 'cron';
import { SchedulerRegistry } from '@nestjs/schedule';
import { EMailerModule } from '@core/email/mailer.module';
import {
  ImapPecMailbox,
  imapConfigFromEnv,
  type PecMailboxFactory,
} from '@apis/invoice-import/pec-imap.client';
import { OutageNotice } from './entity/outage-notice.entity';
import { OutageNoticeRecipient } from './entity/outage-notice-recipient.entity';
import { OutageNoticeState } from './entity/outage-notice-state.entity';
import { OutageNoticesController } from './outage-notices.controller';
import { OUTAGE_MAILBOX_FACTORY, OutageNoticesService } from './outage-notices.service';
import { OUTAGE_IMAP_PREFIX } from './outage-config';

// Cron registrato qui come in invoice-import.module.ts (@nestjs/schedule è
// ESM-only per jest). Il service esce subito se non configurato o spento.
@Module({
  imports: [
    TypeOrmModule.forFeature([OutageNotice, OutageNoticeState, OutageNoticeRecipient]),
    EMailerModule,
  ],
  providers: [
    OutageNoticesService,
    {
      provide: OUTAGE_MAILBOX_FACTORY,
      useValue: (() => {
        const config = imapConfigFromEnv(process.env, OUTAGE_IMAP_PREFIX);
        if (!config) throw new Error('Casella degli avvisi non configurata.');
        return new ImapPecMailbox(config);
      }) satisfies PecMailboxFactory,
    },
  ],
  controllers: [OutageNoticesController],
})
export class OutageNoticesModule implements OnModuleInit {
  constructor(
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly service: OutageNoticesService,
  ) {}

  onModuleInit() {
    const cronTime = process.env.OUTAGE_NOTICE_CRON ?? '*/15 * * * *';
    const job = new CronJob(
      cronTime,
      () => void this.service.runOnce(),
      null,
      false,
      'Europe/Rome',
    );
    this.schedulerRegistry.addCronJob('outage-notices', job);
    job.start();
  }
}
