import { readFileSync } from 'fs';
import { join } from 'path';
import {
  allDatesPast,
  contentHash,
  findPods,
  isEdistribuzioneSender,
  mailHeaders,
  parseNotice,
} from './notice-mail';

const fixture = readFileSync(join(__dirname, 'fixtures', 'lavori-programmati.eml'));

const plainMail = (from: string, body: string, extra = ''): Buffer =>
  Buffer.from(
    `From: ${from}\r\nTo: avvisi@example.it\r\nSubject: Prova\r\nMessage-ID: <x-1@example.it>\r\n` +
      `Date: Tue, 15 Dec 2026 10:00:00 +0000\r\nMIME-Version: 1.0\r\n${extra}` +
      `Content-Type: text/plain; charset=UTF-8\r\n\r\n${body}\r\n`,
  );

const forwardedAsAttachment = (inner: Buffer): Buffer => {
  const b = 'outer-boundary';
  return Buffer.concat([
    Buffer.from(
      `From: persona@example.it\r\nTo: avvisi@example.it\r\nSubject: I: LAVORI PROGRAMMATI\r\n` +
        `Message-ID: <outer-1@example.it>\r\nDate: Tue, 15 Dec 2026 10:00:00 +0000\r\nMIME-Version: 1.0\r\n` +
        `Content-Type: multipart/mixed; boundary="${b}"\r\n\r\n--${b}\r\n` +
        `Content-Type: text/plain; charset=UTF-8\r\n\r\nVedi sotto\r\n--${b}\r\n` +
        `Content-Type: message/rfc822\r\nContent-Disposition: attachment; filename="avviso.eml"\r\n\r\n`,
    ),
    inner,
    Buffer.from(`\r\n--${b}--\r\n`),
  ]);
};

describe('parseNotice', () => {
  it('fixture: parsed, 3 POD in order', async () => {
    const n = await parseNotice(fixture);
    expect(n).not.toBeNull();
    expect(n!.subject).toBe('LAVORI PROGRAMMATI');
    expect(n!.messageId).toBe('<fixture-0001@eu-central-1.amazonses.com>');
    expect(n!.html).toContain('<li>IT001E00000001');
    expect(findPods(n!.text)).toEqual(['IT001E00000001', 'IT001E00000002', 'IT001E00000003']);
  });

  it('other sender → null', async () => {
    expect(await parseNotice(plainMail('a@example.it', 'IT001E00000001 il 18/12/2026'))).toBeNull();
  });

  const allowed = { forwarderAllowed: (a: string) => a.endsWith('@example.it') };
  const inline = (from: string) =>
    Buffer.from(
      plainMail(
        from,
        '---- Messaggio inoltrato ----\r\nDa: no_reply@notifiche.e-distribuzione.com\r\nIT001E00000001 - V ROMA 1 il 18/12/2026',
      )
        .toString('utf8')
        .replace('Subject: Prova', 'Subject: I: LAVORI PROGRAMMATI'),
    );

  it('forwarded as attachment → inner message, outer Message-ID', async () => {
    const n = await parseNotice(forwardedAsAttachment(fixture), allowed);
    expect(n).not.toBeNull();
    expect(n!.from).toContain('e-distribuzione.com');
    expect(n!.subject).toBe('LAVORI PROGRAMMATI');
    expect(n!.messageId).toBe('<outer-1@example.it>');
    expect(findPods(n!.text)).toHaveLength(3);
  });

  it('forwarded inline by an allowed sender → accepted, forward prefix dropped', async () => {
    const n = await parseNotice(inline('persona@example.it'), allowed);
    expect(n).not.toBeNull();
    expect(n!.subject).toBe('LAVORI PROGRAMMATI');
    expect(findPods(n!.text)).toEqual(['IT001E00000001']);
  });

  it('inline forward quoting a lookalike domain → null', async () => {
    const raw = Buffer.from(
      inline('persona@example.it')
        .toString('utf8')
        .replace('notifiche.e-distribuzione.com', 'e-distribuzione.com.evil.it'),
    );
    expect(await parseNotice(raw, allowed)).toBeNull();
  });

  it('forwards from a sender not allowed → null (no relay for anyone)', async () => {
    expect(await parseNotice(forwardedAsAttachment(fixture))).toBeNull();
    expect(await parseNotice(inline('attaccante@evil.it'), allowed)).toBeNull();
  });
});

describe('isEdistribuzioneSender', () => {
  it('sender: subdomain ok, lookalike no', () => {
    expect(isEdistribuzioneSender('no_reply@notifiche.e-distribuzione.com')).toBe(true);
    expect(isEdistribuzioneSender('x@e-distribuzione.com')).toBe(true);
    expect(isEdistribuzioneSender('X@E-Distribuzione.COM')).toBe(true);
    expect(isEdistribuzioneSender('x@e-distribuzione.com.evil.it')).toBe(false);
    expect(isEdistribuzioneSender('x@fake-e-distribuzione.com')).toBe(false);
  });
});

describe('findPods', () => {
  it('POD 15 chars and lowercase, duplicates once', () => {
    expect(findPods('it001e000000011 e IT001E00000002, poi IT001E00000002')).toEqual([
      'IT001E00000001',
      'IT001E00000002',
    ]);
  });

  it('no POD → empty', () => {
    expect(findPods('Gentile Cliente')).toEqual([]);
  });
});

describe('allDatesPast', () => {
  it('future date → false', () => {
    expect(allDatesPast('il 18/12/2026', '2026-12-17')).toBe(false);
  });
  it('today counts as not past', () => {
    expect(allDatesPast('il 18/12/2026', '2026-12-18')).toBe(false);
  });
  it('all past → true', () => {
    expect(allDatesPast('il 18/12/2026 e 10/12/2026', '2026-12-19')).toBe(true);
  });
  it('no date → false', () => {
    expect(allDatesPast('nessuna data', '2026-12-19')).toBe(false);
  });
});

describe('contentHash', () => {
  it('same for texts differing only by whitespace', () => {
    expect(contentHash('a  b\r\n c ')).toBe(contentHash('a b c'));
    expect(contentHash('a b')).not.toBe(contentHash('a c'));
  });

  it('only the POD lines count when present (forward header and signature ignored)', () => {
    const lines =
      'IT001E00000001 - V ROMA 1 il 18/12/2026\nIT001E00000002 - V MILANO il 18/12/2026';
    expect(contentHash(`Gentile Cliente,\n${lines}\nSaluti`)).toBe(
      contentHash(`---- Inoltrato ----\nDa: x\n> ${lines.replace(/\n/g, '\n> ')}\nMario`),
    );
    expect(contentHash('IT001E00000001 il 18/12/2026')).not.toBe(
      contentHash('IT001E00000001 il 19/12/2026'),
    );
  });
});

describe('mailHeaders', () => {
  it('headers of any mail, for the registry', async () => {
    const h = await mailHeaders(plainMail('a@example.it', 'x'));
    expect(h).toEqual({
      messageId: '<x-1@example.it>',
      from: 'a@example.it',
      subject: 'Prova',
      date: new Date('2026-12-15T10:00:00Z'),
    });
  });
});
