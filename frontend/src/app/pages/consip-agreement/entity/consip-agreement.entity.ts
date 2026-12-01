import {IConsipAgreement} from './consip-agreement.interface';
import {Exclude, plainToInstance, Type} from 'class-transformer';
import {AbstractEntity} from '../../../core/entities/abstract.entity';
import {ThirdParty} from '../../third-parties/entity/third-party.entity';
import {DateOnly} from '../../../core/helpers/date.helper';
import type {AgreementStatus} from '../agreement-status';

export interface AgreementContract {
  id: number;
  cig_contract: string | null;
  consip_order: string | null;
  supply_start_date: string | null;
  supply_expiry_date: string | null;
  closed: boolean;
  draft?: boolean;
}

export class ConsipAgreement extends AbstractEntity implements IConsipAgreement {
  name!: string;
  description?: string;
  cig_master!: string;

  @Type(() => Date)
  @DateOnly()
  expiration_date!: Date;

  @DateOnly()
  expiration_date_range?: string[];

  // Da quando si può aderire (null = non nota).
  @Type(() => Date)
  @DateOnly()
  activation_date?: Date | null;

  // Tipo di fornitura indicato (null = prevalente dai contratti, vedi kind).
  supply_kind?: string | null;

  // Calcolati dal backend: stato dalle date e tipo effettivo.
  @Exclude({toPlainOnly: true})
  status?: AgreementStatus;

  @Exclude({toPlainOnly: true})
  kind?: string | null;

  // Contratti non chiusi, non bozze e non scaduti.
  @Exclude({toPlainOnly: true})
  active_contracts?: number;

  safeguard!: boolean;

  @Type(() => Number)
  supplier_id!: number;

  @Exclude({toPlainOnly: true})
  supplier?: ThirdParty;

  // Solo da GET /consip-agreement/:id: contratti di fornitura della convenzione.
  @Exclude({toPlainOnly: true})
  contracts?: AgreementContract[];

  // Solo da GET /consip-agreement/:id: tipo prevalente delle utenze degli
  // ordini (tab aperto dal pulsante «Fabbisogno»), null = nessuna utenza.
  @Exclude({toPlainOnly: true})
  forecast_type?: string | null;

  // Campi inviati in creazione/modifica (senza autore): elenco e navigatore.
  static toPayload(e: ConsipAgreement): Partial<ConsipAgreement> {
    return {
      supplier_id: e.supplier_id,
      name: e.name,
      description: e.description,
      cig_master: e.cig_master,
      safeguard: e.safeguard,
      expiration_date: e.expiration_date,
      activation_date: e.activation_date ?? null,
      supply_kind: e.supply_kind ?? null,
    };
  }

  static create(data?: Partial<ConsipAgreement>): ConsipAgreement {
    return plainToInstance(ConsipAgreement, {
      id: 0,
      name: '',
      description: '',
      safeguard: 0,
      create_date: new Date(),
      update_date: new Date(),
      ...data
    });
  }
}
