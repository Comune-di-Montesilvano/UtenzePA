import { readFileSync } from 'fs';
import { join } from 'path';
import { BadRequestException } from '@nestjs/common';
import { OutageNoticesService } from './outage-notices.service';
import { OutageNoticeStatus } from './enum/outage-notice-status.enum';
import type { SupplyInfo } from './notice-enrich';
import * as q from './outage-notices.queries';

jest.mock('./outage-notices.queries');
const mq = jest.mocked(q);

type Row = Record<string, unknown>;

const fixture = readFileSync(join(__dirname, 'fixtures', 'lavori-programmati.eml'));
const withMessageId = (raw: Buffer, id: string): Buffer =>
  Buffer.from(raw.toString('utf8').replace('<fixture-0001@eu-central-1.amazonses.com>', id));
const withDate = (raw: Buffer, day: string): Buffer =>
  Buffer.from(raw.toString('utf8').replace(/18\/12\/2026/g, day));
const otherMail = Buffer.from(
  'From: a@example.it\r\nTo: avvisi@example.it\r\nSubject: Newsletter\r\nMessage-ID: <news-1@example.it>\r\n' +
    'Date: Tue, 15 Dec 2026 10:00:00 +0000\r\nContent-Type: text/plain\r\n\r\nCiao\r\n',
);

// Repository in memoria: solo i metodi usati dal service.
function fakeRepo(rows: Row[] = []) {
  const matches = (row: Row, where: Row) => Object.entries(where).every(([k, v]) => row[k] === v);
  let nextId = rows.length + 1;
  return {
    rows,
    findOneBy: jest.fn(async (where: Row) => rows.find((r) => matches(r, where)) ?? null),
    find: jest.fn(async () => rows),
    count: jest.fn(async () => rows.length),
    save: jest.fn(async (entity: Row) => {
      if (!entity.id) {
        entity.id = nextId++;
        entity.create_date = entity.create_date ?? new Date();
        rows.push(entity);
      } else Object.assign(rows.find((r) => r.id === entity.id) ?? {}, entity);
      return entity;
    }),
    update: jest.fn(async (criteria: number | Row, patch: Row) => {
      const where = typeof criteria === 'number' ? { id: criteria } : criteria;
      for (const row of rows.filter((r) => matches(r, where))) Object.assign(row, patch);
      return { affected: 1 };
    }),
    delete: jest.fn(async (criteria: Row) => {
      const i = rows.findIndex((r) => matches(r, criteria));
      if (i >= 0) rows.splice(i, 1);
      return { affected: i >= 0 ? 1 : 0 };
    }),
  };
}

function fakeMailbox(messages: { uid: number; raw: Buffer }[], uidValidity = 7) {
  const box = {
    open: jest.fn(async () => ({ uidValidity })),
    fetchSince: jest.fn(async function* (lastUid: number) {
      for (const m of messages.filter((x) => x.uid > lastUid)) yield m;
    }),
    fetchRaw: jest.fn(
      async (_v: number, uid: number) => messages.find((m) => m.uid === uid)?.raw ?? null,
    ),
    close: jest.fn(async () => undefined),
  };
  return box;
}

const ENV = {
  OUTAGE_IMAP_HOST: 'imap.example.it',
  OUTAGE_IMAP_USER: 'avvisi@example.it',
  OUTAGE_IMAP_PASSWORD: 'x',
};

const supply: SupplyInfo = {
  utilityId: 42,
  status: 'A carico del Comune',
  customerCode: null,
  meterNumber: null,
  disconnectable: null,
  assets: [],
  plants: [
    {
      name: 'Pompa nord',
      type: 'Pompa di sollevamento',
      address: null,
      destination: null,
      notes: null,
      assets: [],
    },
  ],
};

describe('OutageNoticesService', () => {
  let state: ReturnType<typeof fakeRepo>;
  let notices: ReturnType<typeof fakeRepo>;
  let recipients: ReturnType<typeof fakeRepo>;
  let mailbox: ReturnType<typeof fakeMailbox>;
  let emailer: { sendMail: jest.Mock; senderAddress: string };
  let service: OutageNoticesService;
  const savedEnv = { ...process.env };

  const build = (messages: { uid: number; raw: Buffer }[], uidValidity = 7) => {
    mailbox = fakeMailbox(messages, uidValidity);
    service = new OutageNoticesService(
      state as never,
      notices as never,
      recipients as never,
      { manager: {} } as never,
      () => mailbox,
      emailer as never,
    );
  };

  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date('2026-12-16T09:00:00Z'),
      doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
    });
    process.env = { ...savedEnv, ...ENV };
    delete process.env.OUTAGE_NOTICES_DISABLED;
    delete process.env.APP_PUBLIC_URL;
    state = fakeRepo([{ id: 1, enabled: true, uid_validity: null, last_uid: null }]);
    notices = fakeRepo();
    recipients = fakeRepo([
      { id: 1, email: 'uno@example.it' },
      { id: 2, email: 'due@example.it' },
    ]);
    emailer = { sendMail: jest.fn(async () => true), senderAddress: 'utenzepa@example.it' };
    mq.supplyInfo.mockImplementation(
      async (_m, pods) => new Map(pods.slice(0, 1).map((p) => [p, supply])),
    );
    mq.recentSentHash.mockImplementation(async (_m, hash, since) =>
      notices.rows.some(
        (r) =>
          r.content_hash === hash &&
          r.status === OutageNoticeStatus.SENT &&
          (r.sent_at as Date) >= since,
      ),
    );
    mq.retryableFailures.mockImplementation(
      async (_m, since) =>
        notices.rows.filter(
          (r) => r.status === OutageNoticeStatus.SEND_FAILED && (r.create_date as Date) >= since,
        ) as never,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    process.env = savedEnv;
  });

  it('avviso valido: inviato in Ccn a tutti, oggetto [UtenzePA], registro SENT con pods e recipients_count', async () => {
    build([{ uid: 1, raw: fixture }]);
    await service.runOnce();

    expect(emailer.sendMail).toHaveBeenCalledTimes(1);
    const [to, subject, text, html, fromName, bcc] = emailer.sendMail.mock.calls[0];
    expect(to).toBe('utenzepa@example.it');
    expect(subject).toBe('[UtenzePA] LAVORI PROGRAMMATI');
    expect(text).toMatch(/^Avviso di e-distribuzione ricevuto il 14\/12\/2026 14:34\./);
    expect(text).toContain('Impianto: Pompa nord (Pompa di sollevamento)');
    expect(text).toContain('Fornitura non presente in UtenzePA');
    expect(html).toContain('Pompa nord');
    expect(fromName).toBe('UtenzePA');
    expect(bcc).toEqual(['uno@example.it', 'due@example.it']);
    expect(notices.rows).toHaveLength(1);
    expect(notices.rows[0]).toMatchObject({
      message_id: '<fixture-0001@eu-central-1.amazonses.com>',
      status: OutageNoticeStatus.SENT,
      recipients_count: 2,
      pods: [
        { pod: 'IT001E00000001', utility_id: 42 },
        { pod: 'IT001E00000002', utility_id: null },
        { pod: 'IT001E00000003', utility_id: null },
      ],
    });
    expect(state.rows[0]).toMatchObject({ uid_validity: '7', last_uid: '1', last_error: null });
    expect(state.rows[0].last_success_at).toBeInstanceOf(Date);
    expect(mailbox.close).toHaveBeenCalled();
  });

  it('link alla scheda solo con APP_PUBLIC_URL', async () => {
    process.env.APP_PUBLIC_URL = 'https://utenze.example.it/';
    build([{ uid: 1, raw: fixture }]);
    await service.runOnce();
    expect(emailer.sendMail.mock.calls[0][2]).toContain(
      'https://utenze.example.it/utilities?selectedId=42',
    );
  });

  it('mittente diverso: IGNORED, nessun invio', async () => {
    build([{ uid: 1, raw: otherMail }]);
    await service.runOnce();
    expect(emailer.sendMail).not.toHaveBeenCalled();
    expect(notices.rows[0]).toMatchObject({
      message_id: '<news-1@example.it>',
      sender: 'a@example.it',
      status: OutageNoticeStatus.IGNORED,
    });
  });

  it('date tutte passate: SKIPPED_OLD', async () => {
    build([{ uid: 1, raw: withDate(fixture, '10/12/2026') }]);
    await service.runOnce();
    expect(emailer.sendMail).not.toHaveBeenCalled();
    expect(notices.rows[0].status).toBe(OutageNoticeStatus.SKIPPED_OLD);
  });

  it('stesso testo già inviato: DUPLICATE', async () => {
    build([
      { uid: 1, raw: fixture },
      { uid: 2, raw: withMessageId(fixture, '<copia@example.it>') },
    ]);
    await service.runOnce();
    expect(emailer.sendMail).toHaveBeenCalledTimes(1);
    expect(notices.rows.map((r) => r.status)).toEqual([
      OutageNoticeStatus.SENT,
      OutageNoticeStatus.DUPLICATE,
    ]);
  });

  it('stesso message_id: nessun nuovo record', async () => {
    build([
      { uid: 1, raw: fixture },
      { uid: 2, raw: fixture },
    ]);
    await service.runOnce();
    expect(notices.rows).toHaveLength(1);
    expect(state.rows[0].last_uid).toBe('2');
  });

  it('UIDVALIDITY cambiata: rilegge da 0, nessun reinvio dei message_id noti', async () => {
    build([{ uid: 1, raw: fixture }], 7);
    await service.runOnce();
    build([{ uid: 1, raw: fixture }], 9);
    state.rows[0].last_uid = '50';
    await service.runOnce();
    expect(mailbox.fetchSince).toHaveBeenCalledWith(0);
    expect(emailer.sendMail).toHaveBeenCalledTimes(1);
    expect(notices.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({ uid_validity: '9', last_uid: '1' });
  });

  it('nessun destinatario: SEND_FAILED «Nessun destinatario»', async () => {
    recipients.rows.splice(0);
    build([{ uid: 1, raw: fixture }]);
    await service.runOnce();
    expect(emailer.sendMail).not.toHaveBeenCalled();
    expect(notices.rows[0]).toMatchObject({
      status: OutageNoticeStatus.SEND_FAILED,
      error: 'Nessun destinatario',
    });
  });

  it('invio fallito poi riuscito al giro dopo (entro 24 ore): SENT', async () => {
    emailer.sendMail.mockResolvedValueOnce(false);
    build([{ uid: 1, raw: fixture }]);
    await service.runOnce();
    expect(notices.rows[0].status).toBe(OutageNoticeStatus.SEND_FAILED);
    expect(emailer.sendMail).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-12-16T20:00:00Z'));
    await service.runOnce();
    expect(emailer.sendMail).toHaveBeenCalledTimes(2);
    expect(mailbox.fetchRaw).toHaveBeenCalledWith(
      7,
      1,
      '<fixture-0001@eu-central-1.amazonses.com>',
    );
    expect(notices.rows[0]).toMatchObject({
      status: OutageNoticeStatus.SENT,
      error: null,
      recipients_count: 2,
    });
  });

  it('oltre 24 ore: resta SEND_FAILED, nessun tentativo', async () => {
    emailer.sendMail.mockResolvedValueOnce(false);
    build([{ uid: 1, raw: fixture }]);
    await service.runOnce();
    jest.setSystemTime(new Date('2026-12-17T10:00:00Z'));
    await service.runOnce();
    expect(emailer.sendMail).toHaveBeenCalledTimes(1);
    expect(notices.rows[0].status).toBe(OutageNoticeStatus.SEND_FAILED);
  });

  const inlineForward = (from: string, subject = 'I: LAVORI PROGRAMMATI', id = '<inline-1@x>') =>
    Buffer.from(
      `From: ${from}\r\nTo: avvisi@example.it\r\nSubject: ${subject}\r\nMessage-ID: ${id}\r\n` +
        'Date: Tue, 15 Dec 2026 10:00:00 +0000\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n' +
        'Vi giro questo avviso.\r\n---- Messaggio inoltrato ----\r\nDa: no_reply@notifiche.e-distribuzione.com\r\n' +
        '> IT001E00000001 - V ROMA 1 CITTÀ il 18/12/2026 dalle ore 09:30 alle ore 17:25\r\n' +
        '> IT001E00000002 - V MILANO SN CITTÀ il 18/12/2026 dalle ore 09:30 alle ore 17:25\r\n' +
        '> IT001E00000003 - V TORINO 33 CITTÀ il 18/12/2026 dalle ore 09:30 alle ore 17:25\r\nMario\r\n',
    );

  it('mail che fa fallire il salvataggio: il giro prosegue e last_uid avanza', async () => {
    build([
      { uid: 1, raw: otherMail },
      { uid: 2, raw: fixture },
    ]);
    notices.save.mockRejectedValueOnce(new Error('Data too long'));
    await service.runOnce();
    expect(emailer.sendMail).toHaveBeenCalledTimes(1);
    expect(state.rows[0].last_uid).toBe('2');
  });

  it('Message-ID oltre 500 caratteri: accorciato e stabile', async () => {
    const long = `<${'x'.repeat(600)}@example.it>`;
    build([{ uid: 1, raw: withMessageId(fixture, long) }]);
    await service.runOnce();
    const id = String(notices.rows[0].message_id);
    expect(id.length).toBeLessThanOrEqual(500);
    build([{ uid: 1, raw: withMessageId(fixture, long) }], 9);
    await service.runOnce();
    expect(notices.rows).toHaveLength(1);
  });

  it('salvataggio fallito dopo l’invio: nessun reinvio ai giri successivi', async () => {
    build([{ uid: 1, raw: fixture }]);
    // Il database cade subito dopo l'invio: qualsiasi scrittura successiva fallisce una volta.
    emailer.sendMail.mockImplementationOnce(async () => {
      notices.save.mockRejectedValueOnce(new Error('connessione persa'));
      notices.update.mockRejectedValueOnce(new Error('connessione persa'));
      return true;
    });
    await service.runOnce();
    jest.setSystemTime(new Date('2026-12-16T10:00:00Z'));
    await service.runOnce();
    expect(emailer.sendMail).toHaveBeenCalledTimes(1);
  });

  it('inoltro in linea dello stesso avviso già inviato: DUPLICATE', async () => {
    build([
      { uid: 1, raw: fixture },
      { uid: 2, raw: inlineForward('persona@example.it') },
    ]);
    await service.runOnce();
    expect(emailer.sendMail).toHaveBeenCalledTimes(1);
    expect(notices.rows[1].status).toBe(OutageNoticeStatus.DUPLICATE);
  });

  it('inoltro da un mittente fuori dai domini dei destinatari: IGNORED', async () => {
    build([{ uid: 1, raw: inlineForward('attaccante@evil.it') }]);
    await service.runOnce();
    expect(emailer.sendMail).not.toHaveBeenCalled();
    expect(notices.rows[0].status).toBe(OutageNoticeStatus.IGNORED);
  });

  it('proprio inoltro rientrato nella casella: IGNORED', async () => {
    build([
      {
        uid: 1,
        raw: inlineForward('utenzepa@example.it', '[UtenzePA] LAVORI PROGRAMMATI', '<own-1@x>'),
      },
    ]);
    await service.runOnce();
    expect(emailer.sendMail).not.toHaveBeenCalled();
    expect(notices.rows[0].status).toBe(OutageNoticeStatus.IGNORED);
  });

  it('ritentativo di un avviso già inoltrato da un doppione: DUPLICATE, niente secondo invio', async () => {
    recipients.rows.splice(0);
    build([{ uid: 1, raw: fixture }]);
    await service.runOnce();
    recipients.rows.push({ id: 3, email: 'tre@example.it' });
    build([
      { uid: 1, raw: fixture },
      { uid: 2, raw: withMessageId(fixture, '<copia@example.it>') },
    ]);
    state.rows[0].last_uid = '1';
    await service.runOnce();
    expect(emailer.sendMail).toHaveBeenCalledTimes(1);
    expect(notices.rows[0].status).toBe(OutageNoticeStatus.DUPLICATE);
  });

  it('spento: casella non aperta', async () => {
    state.rows[0].enabled = false;
    build([{ uid: 1, raw: fixture }]);
    await service.runOnce();
    expect(mailbox.open).not.toHaveBeenCalled();
  });

  it('OUTAGE_NOTICES_DISABLED=true: casella non aperta', async () => {
    process.env.OUTAGE_NOTICES_DISABLED = 'true';
    build([{ uid: 1, raw: fixture }]);
    await service.runOnce();
    expect(mailbox.open).not.toHaveBeenCalled();
  });

  it('non configurato: casella non aperta', async () => {
    delete process.env.OUTAGE_IMAP_HOST;
    build([{ uid: 1, raw: fixture }]);
    expect(service.configured).toBe(false);
    await service.runOnce();
    expect(mailbox.open).not.toHaveBeenCalled();
  });

  it('errore della casella: last_error, nessun crash', async () => {
    build([]);
    mailbox.open.mockRejectedValueOnce(new Error('login fallito'));
    await expect(service.runOnce()).resolves.toBeUndefined();
    expect(state.rows[0].last_error).toBe('login fallito');
  });

  it('addRecipients: list separated by commas, already present skipped', async () => {
    build([]);
    const res = await service.addRecipients(' Tre@Example.it, quattro@example.it; uno@example.it ');
    expect(res).toEqual({
      added: ['tre@example.it', 'quattro@example.it'],
      skipped: ['uno@example.it'],
    });
    expect(recipients.rows.map((r) => r.email)).toEqual(
      expect.arrayContaining(['tre@example.it', 'quattro@example.it']),
    );
    expect(recipients.rows.filter((r) => r.email === 'uno@example.it')).toHaveLength(1);
  });

  it('addRecipients: invalid address, nothing new or empty text = 400 and nothing saved', async () => {
    build([]);
    await expect(service.addRecipients('cinque@example.it, non-una-mail')).rejects.toThrow(
      'non-una-mail',
    );
    expect(recipients.rows.map((r) => r.email)).not.toContain('cinque@example.it');
    await expect(service.addRecipients('uno@example.it')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.addRecipients(' , ')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sendTest: ultimo avviso con [PROVA], nessun avviso = 400', async () => {
    build([{ uid: 1, raw: fixture }]);
    mq.lastNotice.mockResolvedValueOnce(null);
    await expect(service.sendTest()).rejects.toBeInstanceOf(BadRequestException);
    mq.lastNotice.mockResolvedValueOnce({
      id: 5,
      uid_validity: '7',
      uid: '1',
      message_id: '<fixture-0001@eu-central-1.amazonses.com>',
    } as never);
    await service.sendTest();
    expect(emailer.sendMail.mock.calls[0][1]).toBe('[PROVA] [UtenzePA] LAVORI PROGRAMMATI');
    expect(notices.rows).toHaveLength(0);
  });
});
