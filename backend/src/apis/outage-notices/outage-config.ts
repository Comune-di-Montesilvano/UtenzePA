import { imapConfigFromEnv } from '@apis/invoice-import/pec-imap.client';

export const OUTAGE_IMAP_PREFIX = 'OUTAGE_IMAP';

// Casella degli avvisi configurata (OUTAGE_IMAP_HOST, _USER, _PASSWORD).
export const outageNoticesConfigured = (env: NodeJS.ProcessEnv): boolean =>
  imapConfigFromEnv(env, OUTAGE_IMAP_PREFIX) !== null;

// Spegnimento forzato dall'ambiente (default in sviluppo: niente avvisi veri dal PC).
export const outageNoticesForcedOff = (env: NodeJS.ProcessEnv): boolean =>
  (env.OUTAGE_NOTICES_DISABLED ?? '').trim().toLowerCase() === 'true';
