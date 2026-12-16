import { imapConfigFromEnv } from './pec-imap.client';

describe('imapConfigFromEnv', () => {
  it('prefisso diverso: legge solo le sue variabili', () => {
    const env = {
      PEC_IMAP_HOST: 'pec',
      PEC_IMAP_USER: 'u',
      PEC_IMAP_PASSWORD: 'p',
      OUTAGE_IMAP_HOST: 'imap.comune.it',
      OUTAGE_IMAP_PORT: '143',
      OUTAGE_IMAP_USER: 'avvisi@comune.it',
      OUTAGE_IMAP_PASSWORD: 'x',
    };
    expect(imapConfigFromEnv(env, 'OUTAGE_IMAP')).toEqual({
      host: 'imap.comune.it',
      port: 143,
      secure: true,
      user: 'avvisi@comune.it',
      password: 'x',
    });
    expect(imapConfigFromEnv(env)?.host).toBe('pec');
    expect(imapConfigFromEnv({ PEC_IMAP_HOST: 'pec' }, 'OUTAGE_IMAP')).toBeNull();
  });

  it('porta 993 e TLS di default', () => {
    expect(
      imapConfigFromEnv({
        PEC_IMAP_HOST: 'imap.prova.it',
        PEC_IMAP_USER: 'sdi@prova.it',
        PEC_IMAP_PASSWORD: 'x',
      }),
    ).toEqual({
      host: 'imap.prova.it',
      port: 993,
      secure: true,
      user: 'sdi@prova.it',
      password: 'x',
    });
  });

  it('porta e TLS dalle variabili', () => {
    expect(
      imapConfigFromEnv({
        PEC_IMAP_HOST: 'h',
        PEC_IMAP_PORT: '143',
        PEC_IMAP_TLS: 'false',
        PEC_IMAP_USER: 'u',
        PEC_IMAP_PASSWORD: 'p',
      }),
    ).toMatchObject({ port: 143, secure: false });
  });

  it('senza password: non configurato', () => {
    expect(imapConfigFromEnv({ PEC_IMAP_HOST: 'h', PEC_IMAP_USER: 'u' })).toBeNull();
  });
});
