import { dbDay } from '@/helpers/date.helpers';
import { UtilitySupplyEvent } from './entity/utility-supply-event.entity';
import { SupplyEventLike } from './supply-state';

// Conversioni pure, senza servizi: importabili da query e calcoli.

// Giorno 'AAAA-MM-GG' a Roma (il container gira in UTC).
const ROME_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function romeDay(value: Date | string): string {
  return typeof value === 'string' ? value.slice(0, 10) : ROME_DATE.format(value);
}

export function toEventLike(e: UtilitySupplyEvent): SupplyEventLike {
  return {
    id: e.id,
    type: e.type,
    third_party_id_fk: e.third_party_id_fk ?? null,
    requested_on: dbDay(e.requested_on),
    effective_on: dbDay(e.effective_on),
    date_unknown: !!e.date_unknown,
    cancelled_on: dbDay(e.cancelled_on),
    deleted: !!e.deleted,
    utilizer_grant_id_fk: e.utilizer_grant_id_fk ?? null,
    create_date: romeDay(e.create_date ?? new Date()),
  };
}
