import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { maintenance } from '@common/maintenance/maintenance';
import { EMailerService } from '@core/email/email.service';
import { romeToday } from '@apis/consip-agreement/agreement-status';
import { type PecMailbox, type PecMailboxFactory } from '@apis/invoice-import/pec-imap.client';
import { outageNoticesConfigured, outageNoticesForcedOff } from './outage-config';
import { OutageNotice, type OutageNoticePod } from './entity/outage-notice.entity';
import { OutageNoticeState } from './entity/outage-notice-state.entity';
import { OutageNoticeRecipient } from './entity/outage-notice-recipient.entity';
import { OutageNoticeStatus } from './enum/outage-notice-status.enum';
import {
  allDatesPast,
  contentHash,
  findPods,
  mailHeaders,
  parseNotice,
  type ParseOptions,
  type ParsedNotice,
} from './notice-mail';
import {
  checkNote,
  enrichHtml,
  enrichText,
  forwardHeader,
  forwardSubject,
  type LinkFn,
  type SupplyInfo,
} from './notice-enrich';
import * as q from './outage-notices.queries';
import { parseRecipientList } from './recipient-list';

export const OUTAGE_MAILBOX_FACTORY = 'OUTAGE_MAILBOX_FACTORY';

const STATE_ID = 1;
const HOUR = 3_600_000;
const DUPLICATE_WINDOW = 30 * 24 * HOUR;
const RETRY_WINDOW = 24 * HOUR;
const TEST_PREFIX = '[PROVA] ';
const SEND_INTERRUPTED = 'Invio interrotto: controllare se è arrivato';
const OWN_SUBJECT = /^\[(UtenzePA|PROVA)\]/;

export interface OutageNoticesStatus {
  configured: boolean;
  forcedOff: boolean;
  enabled: boolean;
  running: boolean;
  lastRunAt: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
  recipients: number;
  notices: q.RecentNotice[];
}

const errorText = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).slice(0, 500);

// Legge gli avvisi e-distribuzione dalla casella dedicata (sola lettura), li
// copia aggiungendo sotto ogni POD cosa alimenta e li inoltra in Ccn all'elenco.
@Injectable()
export class OutageNoticesService {
  private readonly logger = new Logger(OutageNoticesService.name);
  private running = false;

  constructor(
    @InjectRepository(OutageNoticeState)
    private readonly stateRepo: Repository<OutageNoticeState>,
    @InjectRepository(OutageNotice)
    private readonly noticesRepo: Repository<OutageNotice>,
    @InjectRepository(OutageNoticeRecipient)
    private readonly recipientsRepo: Repository<OutageNoticeRecipient>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @Inject(OUTAGE_MAILBOX_FACTORY)
    private readonly mailboxFactory: PecMailboxFactory,
    private readonly emailer: EMailerService,
  ) {}

  get configured(): boolean {
    return outageNoticesConfigured(process.env);
  }

  get forcedOff(): boolean {
    return outageNoticesForcedOff(process.env);
  }

  get isRunning(): boolean {
    return this.running;
  }

  async getStatus(): Promise<OutageNoticesStatus> {
    const state = await this.state();
    return {
      configured: this.configured,
      forcedOff: this.forcedOff,
      enabled: !!state?.enabled,
      running: this.running,
      lastRunAt: state?.last_run_at ?? null,
      lastSuccessAt: state?.last_success_at ?? null,
      lastError: state?.last_error ?? null,
      recipients: await this.recipientsRepo.count(),
      notices: await q.recentNotices(this.dataSource.manager),
    };
  }

  async setEnabled(enabled: boolean): Promise<void> {
    await this.stateRepo.update(STATE_ID, { enabled });
  }

  recipients(): Promise<OutageNoticeRecipient[]> {
    return this.recipientsRepo.find({ order: { email: 'ASC' } });
  }

  // Uno o più indirizzi separati da virgola, punto e virgola, spazi o a capo: un indirizzo non
  // valido blocca tutto, quelli già presenti si saltano.
  async addRecipients(text: string): Promise<{ added: string[]; skipped: string[] }> {
    const { emails, invalid } = parseRecipientList(text);
    if (invalid.length) {
      throw new BadRequestException(`Indirizzi non validi: ${invalid.join(', ')}.`);
    }
    if (!emails.length) throw new BadRequestException('Nessun indirizzo email indicato.');
    const present = new Set((await this.recipientsRepo.find()).map((r) => r.email.toLowerCase()));
    const added = emails.filter((e) => !present.has(e));
    const skipped = emails.filter((e) => present.has(e));
    if (!added.length) {
      throw new BadRequestException(
        skipped.length === 1
          ? `${skipped[0]} è già nell'elenco.`
          : "Gli indirizzi sono già tutti nell'elenco.",
      );
    }
    for (const email of added) {
      await this.recipientsRepo.save({ email } as OutageNoticeRecipient);
    }
    return { added, skipped };
  }

  async removeRecipient(id: number): Promise<void> {
    await this.recipientsRepo.delete({ id });
  }

  // Non lancia mai: gli errori finiscono nello stato (cron e «Leggi ora» in background).
  async runOnce(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      if (!this.configured || this.forcedOff || maintenance.active) return;
      const state = await this.state();
      if (!state?.enabled) return;
      await this.stateRepo.update(STATE_ID, { last_run_at: new Date() });
      const box = this.mailboxFactory();
      try {
        const { uidValidity } = await box.open();
        const sameBox = state.uid_validity != null && Number(state.uid_validity) === uidValidity;
        // Casella ricreata: si rilegge tutto, il registro evita i reinvii.
        const lastUid = sameBox ? Number(state.last_uid ?? 0) : 0;
        if (!sameBox) {
          await this.stateRepo.update(STATE_ID, {
            uid_validity: String(uidValidity),
            last_uid: '0',
          });
        }
        const handled = new Set<number>();
        for await (const { uid, raw } of box.fetchSince(lastUid)) {
          // Un messaggio che non si riesce a elaborare non ferma la casella: resta
          // nel registro in errore (dashboard) e si passa al successivo.
          try {
            const id = await this.handle(uidValidity, uid, raw);
            if (id) handled.add(id);
          } catch (error) {
            await this.recordFailure(uidValidity, uid, raw, error);
          }
          await this.stateRepo.update(STATE_ID, { last_uid: String(uid) });
        }
        await this.retryFailed(box, handled);
      } finally {
        await box.close();
      }
      await this.stateRepo.update(STATE_ID, { last_success_at: new Date(), last_error: null });
    } catch (error) {
      this.logger.warn(`Lettura degli avvisi non riuscita: ${errorText(error)}`);
      await this.stateRepo
        .update(STATE_ID, { last_error: errorText(error) })
        .catch(() => undefined);
    } finally {
      this.running = false;
    }
  }

  // Manda all'elenco l'ultimo avviso registrato, marcato [PROVA]; il registro non cambia.
  async sendTest(): Promise<void> {
    if (!this.configured) throw new BadRequestException('Casella degli avvisi non configurata.');
    const last = await q.lastNotice(this.dataSource.manager);
    if (!last) throw new BadRequestException('Nessun avviso ricevuto da inviare come prova.');
    const box = this.mailboxFactory();
    let notice: ParsedNotice | null;
    try {
      await box.open();
      const raw = await box.fetchRaw(Number(last.uid_validity), Number(last.uid), last.message_id);
      if (!raw) throw new BadRequestException("L'ultimo avviso non è più nella casella.");
      notice = await parseNotice(raw, await this.parseOptions());
    } finally {
      await box.close();
    }
    if (!notice) throw new BadRequestException("L'ultimo avviso non è di e-distribuzione.");
    const result = await this.forward(notice, TEST_PREFIX);
    if (result.error) throw new BadRequestException(result.error);
  }

  /** Un messaggio nuovo della casella; restituisce l'id del registro se creato. */
  private async handle(uidValidity: number, uid: number, raw: Buffer): Promise<number | null> {
    const headers = await mailHeaders(raw);
    if (await this.noticesRepo.findOneBy({ message_id: headers.messageId })) return null;
    const base = {
      message_id: headers.messageId,
      uid_validity: String(uidValidity),
      uid: String(uid),
      sender: headers.from.slice(0, 320),
      subject: headers.subject.slice(0, 500),
      received_at: headers.date,
    };
    const notice = this.isOwnForward(headers)
      ? null
      : await parseNotice(raw, await this.parseOptions());
    if (!notice) {
      const row = await this.noticesRepo.save({
        ...base,
        status: OutageNoticeStatus.IGNORED,
      } as OutageNotice);
      return row.id;
    }
    const hash = contentHash(notice.text);
    const info = await this.supplyInfo(notice);
    const pods: OutageNoticePod[] = [...info.pods].map((pod) => ({
      pod,
      utility_id: info.map.get(pod)?.utilityId ?? null,
    }));
    const row = {
      ...base,
      sender: notice.from.slice(0, 320),
      subject: notice.subject.slice(0, 500),
      received_at: notice.date ?? headers.date,
      content_hash: hash,
      pods,
    };
    const skip = await this.skipReason(notice, hash);
    if (skip) {
      const saved = await this.noticesRepo.save({ ...row, status: skip } as OutageNotice);
      return saved.id;
    }
    // Registrato prima dell'invio: se il database cade subito dopo, la riga resta
    // «interrotto» (in dashboard) e non si rimanda a tutto l'elenco a ogni giro.
    const saved = await this.noticesRepo.save({
      ...row,
      status: OutageNoticeStatus.SEND_FAILED,
      error: SEND_INTERRUPTED,
    } as OutageNotice);
    const result = await this.forward(notice, '', info.map);
    await this.noticesRepo.update(saved.id, {
      status: result.error ? OutageNoticeStatus.SEND_FAILED : OutageNoticeStatus.SENT,
      ...this.sendOutcome(result),
    });
    return saved.id;
  }

  // Avviso da non inoltrare: date tutte passate, o stesso testo già inoltrato di recente.
  private async skipReason(notice: ParsedNotice, hash: string): Promise<OutageNoticeStatus | null> {
    if (allDatesPast(notice.text, romeToday())) return OutageNoticeStatus.SKIPPED_OLD;
    const since = new Date(Date.now() - DUPLICATE_WINDOW);
    if (await q.recentSentHash(this.dataSource.manager, hash, since)) {
      return OutageNoticeStatus.DUPLICATE;
    }
    return null;
  }

  // Messaggio non elaborabile: in errore nel registro (si ritenta come un invio fallito).
  private async recordFailure(
    uidValidity: number,
    uid: number,
    raw: Buffer,
    error: unknown,
  ): Promise<void> {
    this.logger.warn(`Messaggio ${uid} degli avvisi non elaborato: ${errorText(error)}`);
    try {
      const headers = await mailHeaders(raw).catch(() => null);
      const messageId = headers?.messageId ?? `<uid-${uidValidity}-${uid}>`;
      if (await this.noticesRepo.findOneBy({ message_id: messageId })) return;
      await this.noticesRepo.save({
        message_id: messageId,
        uid_validity: String(uidValidity),
        uid: String(uid),
        sender: (headers?.from ?? '').slice(0, 320),
        subject: (headers?.subject ?? '').slice(0, 500),
        received_at: headers?.date ?? null,
        status: OutageNoticeStatus.SEND_FAILED,
        error: `Non elaborato: ${errorText(error)}`.slice(0, 500),
      } as OutageNotice);
    } catch (again) {
      this.logger.warn(`Errore del messaggio ${uid} non registrato: ${errorText(again)}`);
    }
  }

  // Invii falliti delle ultime 24 ore (dalla prima lettura): si rilegge il messaggio
  // e si rifanno i controlli (un doppione inoltrato nel frattempo non si rimanda).
  private async retryFailed(box: PecMailbox, handled: Set<number>): Promise<void> {
    const since = new Date(Date.now() - RETRY_WINDOW);
    for (const row of await q.retryableFailures(this.dataSource.manager, since)) {
      if (handled.has(row.id) || row.error === SEND_INTERRUPTED) continue;
      try {
        const raw = await box.fetchRaw(Number(row.uid_validity), Number(row.uid), row.message_id);
        if (!raw) {
          await this.noticesRepo.update(row.id, { error: 'Messaggio non più nella casella' });
          continue;
        }
        const notice = await parseNotice(raw, await this.parseOptions());
        if (!notice) {
          await this.noticesRepo.update(row.id, {
            status: OutageNoticeStatus.IGNORED,
            error: null,
          });
          continue;
        }
        const skip = await this.skipReason(notice, row.content_hash ?? contentHash(notice.text));
        if (skip) {
          await this.noticesRepo.update(row.id, { status: skip, error: null });
          continue;
        }
        const result = await this.forward(notice, '');
        await this.noticesRepo.update(row.id, {
          status: result.error ? OutageNoticeStatus.SEND_FAILED : OutageNoticeStatus.SENT,
          ...this.sendOutcome(result),
        });
      } catch (error) {
        this.logger.warn(`Ritentativo dell'avviso ${row.id} non riuscito: ${errorText(error)}`);
      }
    }
  }

  // Inoltri della casella SMTP di UtenzePA rientrati (stessa casella per invio e lettura).
  private isOwnForward(headers: { from: string; subject: string }): boolean {
    const own = (this.emailer.senderAddress ?? '').trim().toLowerCase();
    return (!!own && headers.from.toLowerCase() === own) || OWN_SUBJECT.test(headers.subject);
  }

  // Inoltro accettato solo dal dominio della casella di UtenzePA o da un destinatario:
  // la casella riceve da chiunque, e l'inoltro parte da un indirizzo fidato del Comune.
  private async parseOptions(): Promise<ParseOptions> {
    const own = (this.emailer.senderAddress ?? '').trim().toLowerCase();
    const ownDomain = own.includes('@') ? own.split('@').pop() : null;
    const recipients = new Set(
      (await this.recipientsRepo.find()).map((r) => r.email.trim().toLowerCase()),
    );
    return {
      forwarderAllowed: (address) =>
        recipients.has(address) || (!!ownDomain && address.split('@').pop() === ownDomain),
    };
  }

  private sendOutcome(result: { error: string | null; recipients: number }): Partial<OutageNotice> {
    return result.error
      ? { error: result.error, sent_at: null, recipients_count: null }
      : { error: null, sent_at: new Date(), recipients_count: result.recipients };
  }

  private async supplyInfo(
    notice: ParsedNotice,
  ): Promise<{ pods: string[]; map: Map<string, SupplyInfo> }> {
    const pods = findPods(notice.text);
    return { pods, map: await q.supplyInfo(this.dataSource.manager, pods) };
  }

  private async forward(
    notice: ParsedNotice,
    prefix: string,
    known?: Map<string, SupplyInfo>,
  ): Promise<{ error: string | null; recipients: number }> {
    const bcc = (await this.recipientsRepo.find({ order: { email: 'ASC' } })).map((r) => r.email);
    if (!bcc.length) return { error: 'Nessun destinatario', recipients: 0 };
    const to = this.emailer.senderAddress;
    if (!to) return { error: 'Casella di invio (USERNAME_EMAIL) non configurata', recipients: 0 };
    const map = known ?? (await this.supplyInfo(notice)).map;
    const link = this.linkFn();
    const header = forwardHeader(notice.date);
    const note = checkNote();
    const text = `${header.text}\n\n${enrichText(notice.text, map, link, note.text)}`;
    const html = notice.html
      ? header.html + enrichHtml(notice.html, map, link, note.html)
      : undefined;
    const subject = prefix + forwardSubject(notice.subject || 'Avviso e-distribuzione');
    const ok = await this.emailer.sendMail(to, subject, text, html, 'UtenzePA', bcc);
    return ok
      ? { error: null, recipients: bcc.length }
      : { error: 'Invio non riuscito', recipients: 0 };
  }

  private linkFn(): LinkFn {
    const base = (process.env.APP_PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
    return (id) => (base ? `${base}/utilities?selectedId=${id}` : null);
  }

  private state(): Promise<OutageNoticeState | null> {
    return this.stateRepo.findOneBy({ id: STATE_ID });
  }
}
