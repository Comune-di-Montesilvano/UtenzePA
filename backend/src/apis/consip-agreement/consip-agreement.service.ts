import { BadRequestException, Injectable } from '@nestjs/common';
import { DateHelper } from '@/helpers/date.helpers';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConsipAgreement } from '@apis/consip-agreement/entity/consip-agreement.entity';
import { CreateConsipAgreementDto } from '@apis/consip-agreement/dto/create-consip-agreement.dto';
import { UpdateConsipAgreementDto } from '@apis/consip-agreement/dto/update-consip-agreement.dto';
import { BaseService } from '@apis/shared/base.service';
import { SearchConsipAgreementDto } from '@apis/consip-agreement/dto/search-consip-agreement.dto';
import { Contract } from '@apis/contracts/entity/contract.entity';
import { AuditAction } from '@apis/audit-log/entity/audit-log.entity';
import {
  BudgetCommitmentsService,
  CommitmentRow,
} from '@apis/budget-commitments/budget-commitments.service';
import {
  activeContractCounts,
  agreementTypeCounts,
  utilityTypeCounts,
} from './consip-agreement.queries';
import {
  agreementStatus,
  isContractInProgress,
  Recommendation,
  recommendations,
  romeToday,
  ymd,
} from './agreement-status';

export type AgreementContract = Pick<
  Contract,
  | 'id'
  | 'cig_contract'
  | 'consip_order'
  | 'supply_start_date'
  | 'supply_expiry_date'
  | 'closed'
  | 'draft'
>;

export interface AgreementCommitments {
  items: CommitmentRow[];
  totals: { amount: number; spent: number; remaining: number };
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

const TYPE_ORDER = ['LIGHT', 'GAS', 'WATER', 'INTERNET'];

// Tipo con più utenze; a pari merito nell'ordine luce, gas, acqua,
// connettività. null senza utenze di un tipo noto.
export function predominantType(
  rows: { hard_type: string | null; n: number | string }[],
): string | null {
  const known = rows.filter((r) => r.hard_type && TYPE_ORDER.includes(r.hard_type));
  known.sort(
    (a, b) =>
      Number(b.n) - Number(a.n) ||
      TYPE_ORDER.indexOf(a.hard_type as string) - TYPE_ORDER.indexOf(b.hard_type as string),
  );
  return known[0]?.hard_type ?? null;
}

@Injectable()
export class ConsipAgreementService extends BaseService<
  ConsipAgreement,
  CreateConsipAgreementDto,
  UpdateConsipAgreementDto
> {
  protected readonly entityName = 'consip_agreement';
  protected readonly relations = ['supplier', 'created_by', 'updated_by'];

  constructor(
    @InjectRepository(ConsipAgreement)
    protected readonly repo: Repository<ConsipAgreement>,
    @InjectRepository(Contract)
    private readonly contractRepo: Repository<Contract>,
    private readonly commitmentsService: BudgetCommitmentsService,
  ) {
    super();
  }

  // Scheda: la convenzione con i contratti attuativi collegati.
  async findOneWithContracts(
    id: number,
  ): Promise<ConsipAgreement & { contracts: AgreementContract[]; forecast_type: string | null }> {
    const agreement = await this.findOne(id);
    if (!agreement) throw new BadRequestException('Convenzione non trovata');
    const contracts = await this.contractRepo.find({
      where: { consip_agreement_id: id, deleted: false },
      select: {
        id: true,
        cig_contract: true,
        consip_order: true,
        supply_start_date: true,
        supply_expiry_date: true,
        closed: true,
        draft: true,
      },
      order: { supply_start_date: 'DESC', id: 'DESC' },
    });
    // Tipo prevalente delle utenze degli ordini: la scheda apre la pagina
    // Fabbisogno su quel tab.
    const forecast_type = contracts.length
      ? predominantType(
          await utilityTypeCounts(
            this.contractRepo.manager,
            contracts.map((c) => c.id),
          ),
        )
      : null;
    const today = romeToday();
    const active_contracts = contracts.filter((c) => isContractInProgress(c, today)).length;
    return {
      ...agreement,
      contracts,
      forecast_type,
      status: agreementStatus(agreement, today, active_contracts),
      active_contracts,
      kind: agreement.supply_kind ?? forecast_type,
    };
  }

  // Impegni dei contratti della convenzione, ciascuno una volta; totali sui soli importi noti.
  async commitments(id: number): Promise<AgreementCommitments> {
    const items = await this.commitmentsService.listRows({ consip_agreement_id: id });
    const withAmount = items.filter((r) => r.amount !== null);
    return {
      items,
      totals: {
        amount: round2(withAmount.reduce((s, r) => s + (r.amount ?? 0), 0)),
        spent: round2(items.reduce((s, r) => s + r.spent, 0)),
        remaining: round2(withAmount.reduce((s, r) => s + (r.remaining ?? 0), 0)),
      },
    };
  }

  async linkContract(id: number, contractId: number, userId: number): Promise<void> {
    const agreement = await this.repo.findOne({ where: { id, deleted: false } });
    if (!agreement) throw new BadRequestException('Convenzione non trovata');
    const contract = await this.contract(contractId);
    if (contract.supplier_id_fk !== agreement.supplier_id) {
      throw new BadRequestException(
        'Il contratto è di un fornitore diverso da quello della convenzione',
      );
    }
    if (contract.consip_agreement_id && contract.consip_agreement_id !== id) {
      throw new BadRequestException(
        'Contratto già collegato a un’altra convenzione: scollegarlo prima da quella',
      );
    }
    await this.setAgreement(contract, id, userId);
  }

  async unlinkContract(id: number, contractId: number, userId: number): Promise<void> {
    const contract = await this.contract(contractId);
    if (contract.consip_agreement_id !== id) {
      throw new BadRequestException('Il contratto non è collegato a questa convenzione');
    }
    await this.setAgreement(contract, null, userId);
  }

  private async contract(contractId: number): Promise<Contract> {
    const contract = await this.contractRepo.findOne({ where: { id: contractId, deleted: false } });
    if (!contract) throw new BadRequestException('Contratto non trovato');
    return contract;
  }

  // Modifica del contratto: l'audit va sul contratto, come dalla sua scheda.
  private async setAgreement(
    contract: Contract,
    agreementId: number | null,
    userId: number,
  ): Promise<void> {
    const previous = contract.consip_agreement_id ?? null;
    if (previous === agreementId) return;
    contract.consip_agreement_id = agreementId as number;
    contract.updated_by_user_id = userId;
    await this.contractRepo.save(contract);
    try {
      await this.auditLogService?.record({
        entityName: 'contract',
        entityId: contract.id,
        action: AuditAction.UPDATE,
        userId,
        fields: [{ fieldName: 'consip_agreement_id', oldValue: previous, newValue: agreementId }],
      });
    } catch (error) {
      console.error(
        '[ConsipAgreementService] Errore durante la registrazione audit del contratto',
        error,
      );
    }
  }

  // Attivazione dopo la scadenza (anche confrontata con il valore già salvato) = 400.
  private assertDates(
    dto: { activation_date?: unknown; expiration_date?: unknown },
    current?: ConsipAgreement,
  ): void {
    const pick = (k: 'activation_date' | 'expiration_date'): string | null =>
      ymd((k in dto ? dto[k] : current?.[k]) as string | Date | null);
    const from = pick('activation_date');
    const to = pick('expiration_date');
    if (from && to && from > to) {
      throw new BadRequestException(
        'La data di attivazione non può essere successiva alla scadenza.',
      );
    }
  }

  async create(dto: CreateConsipAgreementDto, userId?: number): Promise<ConsipAgreement> {
    this.assertDates(dto);
    return super.create(dto, userId);
  }

  async update(
    id: number,
    dto: UpdateConsipAgreementDto,
    userId?: number,
  ): Promise<ConsipAgreement> {
    const current = await this.repo.findOne({ where: { id } });
    if (current) this.assertDates(dto, current);
    return super.update(id, dto, userId);
  }

  // Per tipo di fornitura: convenzione attiva a cui aderire e prossima in arrivo.
  async recommended(): Promise<Recommendation[]> {
    const list = await this.findAll();
    return recommendations(
      list.map((a) => ({ ...a, kind: a.kind ?? null, safeguard: !!Number(a.safeguard) })),
      romeToday(),
    );
  }

  // Stato dalle date e tipo effettivo (indicato o prevalente dei contratti).
  private async annotate(items: ConsipAgreement[]): Promise<ConsipAgreement[]> {
    if (!items.length) return items;
    const counts = await agreementTypeCounts(
      this.repo.manager,
      items.map((a) => a.id),
    );
    const today = romeToday();
    const active = await activeContractCounts(
      this.repo.manager,
      items.map((a) => a.id),
      today,
    );
    const activeOf = (id: number): number =>
      Number((active ?? []).find((r) => Number(r.agreement_id) === id)?.n ?? 0);
    return items.map((a) =>
      Object.assign(a, {
        active_contracts: activeOf(a.id),
        status: agreementStatus(a, today, activeOf(a.id)),
        kind:
          a.supply_kind ??
          predominantType((counts ?? []).filter((r) => Number(r.agreement_id) === a.id)),
      }),
    );
  }

  async findAll(filters?: SearchConsipAgreementDto): Promise<ConsipAgreement[]> {
    const alias = this.entityName;
    const qb = this.repo.createQueryBuilder(alias);
    qb.where(`${alias}.deleted = :deleted`, { deleted: filters?.deleted ?? false });
    qb.leftJoinAndSelect(`${alias}.supplier`, 'supplier');

    if (filters) {
      // Solo colonne note: il nome del filtro finisce nello SQL e nei parametri.
      for (const key of ['name', 'description', 'cig_master'] as const) {
        const value = filters[key];
        if (value === undefined || value === null || value === '') continue;
        qb.andWhere(`${alias}.${key} LIKE :${key}`, { [key]: `%${value}%` });
      }
      for (const key of ['supplier_id', 'safeguard'] as const) {
        const value = filters[key];
        if (value === undefined || value === null) continue;
        qb.andWhere(`${alias}.${key} = :${key}`, { [key]: value });
      }
      const range = filters.expiration_date_range;
      if (range?.[0]) {
        qb.andWhere(`${alias}.expiration_date >= :expiration_date_start`, {
          expiration_date_start: DateHelper.dateOnly(range[0]),
        });
      }
      if (range?.[1]) {
        qb.andWhere(`${alias}.expiration_date <= :expiration_date_end`, {
          expiration_date_end: DateHelper.dateOnly(range[1]),
        });
      }
    }
    const items = await this.annotate(await qb.orderBy(`${alias}.id`, 'ASC').getMany());
    return filters?.status ? items.filter((a) => a.status === filters.status) : items;
  }
}
