// Esito di un messaggio letto dalla casella degli avvisi.
export enum OutageNoticeStatus {
  SENT = 'SENT',
  IGNORED = 'IGNORED',
  SEND_FAILED = 'SEND_FAILED',
  SKIPPED_OLD = 'SKIPPED_OLD',
  DUPLICATE = 'DUPLICATE',
}
