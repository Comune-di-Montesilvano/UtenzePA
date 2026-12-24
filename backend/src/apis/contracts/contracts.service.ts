import { ContractKind } from './enum/contract-kind.enum';
import { BadRequestException, Injectable } from '@nestjs/common';
import { DateHelper } from '@/helpers/date.helpers';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Contract } from '@apis/contracts/entity/contract.entity';
import { ContractUtility } from '@apis/contracts/entity/contract-utility.entity';
import { CreateContractDto } from '@apis/contracts/dto/create-contract.dto';
import { UpdateContractDto } from '@apis/contracts/dto/update-contract.dto';
import { SearchContractDto } from '@apis/contracts/dto/search-contract.dto';
import { BaseService, toFindOptionsRelations } from '@apis/shared/base.service';
import { AuditAction } from '@apis/audit-log/entity/audit-log.entity';
import { replacedContractPatch } from './replace-contract';
import { draftError, NOT_DRAFT_SQL } from './contract-draft';
import { todayIso } from '@apis/utilizer-grant/real-estate-contract.calc';

// Assente = ordinario.
const isCigRequired = (kind: ContractKind | null | undefined): boolean =>
  (kind ?? ContractKind.STANDARD) === ContractKind.STANDARD;

@Injectable()
export class ContractsService extends BaseService<Contract, CreateContractDto, UpdateContractDto> {
  protected readonly entityName = 'contract';
  protected readonly relations = [
    'supplier',
    'consipAgreement',
    'utilities',
    'created_by',
    'updated_by',
  ];

  constructor(
    @InjectRepository(Contract)
    protected readonly repo: Repository<Contract>,
    @InjectRepository(ContractUtility)
    private readonly contractUtilityRepo: Repository<ContractUtility>,
    private readonly dataSource: DataSource,
  ) {
    super();
  }

  async findAll(filters?: SearchContractDto): Promise<Contract[]> {
    const alias = this.entityName;
    const qb = this.repo.createQueryBuilder(alias);
    qb.where(`${alias}.deleted = :deleted`, { deleted: filters?.deleted ?? false });
    qb.leftJoinAndSelect(`${alias}.supplier`, 'supplier');
    qb.leftJoinAndSelect(`${alias}.utilities`, 'utilities');
    // Tipo delle utenze: l'elenco le conta per tipo contatore.
    qb.leftJoinAndSelect('utilities.utilityType', 'utilityType');
    // Mostrata in tabella contratti (colonna Convenzione CONSIP).
    qb.leftJoinAndSelect(`${alias}.consipAgreement`, 'consipAgreement');

    if (filters) {
      if (filters.utility_id) {
        qb.innerJoin(`${alias}.utilities`, 'filtered_utility', 'filtered_utility.id = :utilityId', {
          utilityId: filters.utility_id,
        });
      }
      if (filters.utility_type_id_fk) {
        qb.innerJoin(
          `${alias}.utilities`,
          'typed_utility',
          'typed_utility.utility_type_id_fk = :utilityTypeId AND typed_utility.deleted = false',
          { utilityTypeId: filters.utility_type_id_fk },
        );
      }
      if (filters.supply_expiry_date_range) {
        const range = filters.supply_expiry_date_range;
        if (range[0])
          qb.andWhere(`${alias}.supply_expiry_date >= :expiry_start`, {
            expiry_start: DateHelper.dateOnly(range[0]),
          });
        if (range[1])
          qb.andWhere(`${alias}.supply_expiry_date <= :expiry_end`, {
            expiry_end: DateHelper.dateOnly(range[1]),
          });
      }
      if (filters.supplier_id_fk) {
        qb.andWhere(`${alias}.supplier_id_fk = :supplier_id_fk`, {
          supplier_id_fk: filters.supplier_id_fk,
        });
      }
      if (filters.missing_cig) {
        qb.andWhere(
          `TRIM(COALESCE(${alias}.cig_contract, '')) = '' AND ${alias}.contract_kind = '${ContractKind.STANDARD}' AND ${NOT_DRAFT_SQL(alias)}`,
        );
      }
      if (filters.closed !== undefined) {
        qb.andWhere(`${alias}.closed = :closed`, { closed: filters.closed });
      }
      if (filters.draft !== undefined) {
        qb.andWhere(`${alias}.draft = :draft`, { draft: filters.draft });
      }
      if (filters.consip_order) {
        qb.andWhere(`${alias}.consip_order LIKE :consip_order`, {
          consip_order: `%${filters.consip_order}%`,
        });
      }
      if (filters.cig_contract) {
        qb.andWhere(`${alias}.cig_contract LIKE :cig_contract`, {
          cig_contract: `%${filters.cig_contract}%`,
        });
      }
    }

    return qb.orderBy(`${alias}.id`, 'ASC').getMany();
  }

  // CIG univoco tra contratti non cancellati (trim, case-insensitive).
  // Check applicativo, non indice DB (soft delete). La SQL fa solo da
  // prefiltro, l'uguaglianza esatta è in JS.
  private async assertCigAvailable(
    cig: string | null | undefined,
    excludeId: number | null,
  ): Promise<void> {
    const normalized = (cig ?? '').trim().toLowerCase();
    if (!normalized) return;
    const qb = this.repo
      .createQueryBuilder('c')
      .where('c.deleted = false')
      .andWhere('LOWER(c.cig_contract) LIKE :cig', { cig: `%${normalized}%` });
    if (excludeId !== null) qb.andWhere('c.id <> :excludeId', { excludeId });
    const conflict = (await qb.getMany()).find(
      (c) => (c.cig_contract ?? '').trim().toLowerCase() === normalized,
    );
    if (conflict) {
      throw new BadRequestException(`CIG ${cig.trim()} già usato dal contratto ${conflict.id}.`);
    }
  }

  // CIG obbligatorio solo per i contratti ordinari e non chiusi (storico).
  private assertCigPresent(
    cig: string | null | undefined,
    kind: ContractKind | null | undefined,
    closed?: boolean | null,
  ): void {
    if (isCigRequired(kind) && !closed && !(cig ?? '').trim()) {
      throw new BadRequestException(
        'CIG obbligatorio: inseriscilo oppure scegli la tipologia "Escluso da CIG" o "A titolo gratuito".',
      );
    }
  }

  async create(dto: CreateContractDto, userId?: number): Promise<Contract> {
    const { utility_ids, replaces_contract_id: replacesId, ...rest } = dto;
    const draftProblem = draftError(rest);
    if (draftProblem) throw new BadRequestException(draftProblem);
    // Una bozza non chiude il contratto che sostituirà: il rinnovo si
    // completa a mano quando l'ordine è emesso.
    const replaces_contract_id = rest.draft ? undefined : replacesId;
    if (!rest.draft) this.assertCigPresent(rest.cig_contract, rest.contract_kind, rest.closed);
    if (isCigRequired(rest.contract_kind)) await this.assertCigAvailable(rest.cig_contract, null);
    // Rinnovo: il contratto sostituito si chiude nella stessa transazione.
    const previous = replaces_contract_id
      ? await this.repo.findOne({ where: { id: replaces_contract_id, deleted: false } as never })
      : null;
    if (replaces_contract_id && !previous)
      throw new BadRequestException('Contratto precedente non trovato.');
    // Una bozza non si chiude: non può essere il contratto sostituito da un rinnovo.
    if (previous?.draft) {
      throw new BadRequestException(
        'Il contratto precedente è una bozza: non si rinnova, togli la spunta Bozza e inserisci il CIG.',
      );
    }
    const previousSnapshot: Record<string, unknown> | null = previous ? { ...previous } : null;
    let previousPatch: Record<string, unknown> | null = null;

    const saved = await this.dataSource.transaction(async (manager) => {
      const entity = manager.create(Contract, {
        ...rest,
        ...(userId !== undefined && { created_by_user_id: userId, updated_by_user_id: userId }),
      });
      const savedEntity = await manager.save(Contract, entity);

      if (utility_ids && utility_ids.length > 0) {
        const rows = utility_ids.map((utilityId: number) =>
          manager.create(ContractUtility, { contract_id: savedEntity.id, utility_id: utilityId }),
        );
        try {
          await manager.save(ContractUtility, rows);
        } catch (error) {
          throw new BadRequestException(
            'Errore durante il salvataggio delle utenze associate: ' +
              (error instanceof Error ? error.message : String(error)),
          );
        }
      }

      if (previous) {
        previousPatch = replacedContractPatch(
          previous.supply_expiry_date,
          rest.supply_start_date,
          todayIso(),
        );
        Object.assign(previous, previousPatch);
        if (userId !== undefined) previous.updated_by_user_id = userId;
        await manager.save(Contract, previous);
      }

      return manager.findOne(Contract, {
        where: { id: savedEntity.id },
        relations: toFindOptionsRelations<Contract>(this.relations),
      });
    });

    await this.recordAudit(AuditAction.CREATE, saved.id, userId ?? saved.updated_by_user_id, []);
    if (previous && previousSnapshot && previousPatch) {
      try {
        const changes = await this.diffFields(
          previousSnapshot,
          previous as unknown as Record<string, unknown>,
          previousPatch,
        );
        await this.recordAudit(
          AuditAction.UPDATE,
          previous.id,
          userId ?? saved.updated_by_user_id,
          changes,
        );
      } catch (error) {
        console.error(`[ContractsService] Errore audit del contratto sostituito`, error);
      }
    }
    return saved;
  }

  async update(id: number, updateDto: UpdateContractDto, userId?: number): Promise<Contract> {
    const { utility_ids, ...rest } = updateDto;

    const before = await this.repo.findOne({ where: { id } as never });
    if (!before) throw new BadRequestException('elemento non trovato');
    // Regole valutate sullo stato risultante: dto sopra il salvato.
    const next = {
      draft: rest.draft !== undefined ? rest.draft : before.draft,
      closed: rest.closed !== undefined ? rest.closed : before.closed,
      supply_start_date:
        rest.supply_start_date !== undefined ? rest.supply_start_date : before.supply_start_date,
      supply_expiry_date:
        rest.supply_expiry_date !== undefined ? rest.supply_expiry_date : before.supply_expiry_date,
    };
    const draftProblem = draftError(next, before);
    if (draftProblem) throw new BadRequestException(draftProblem);
    if (!next.draft) {
      this.assertCigPresent(
        rest.cig_contract !== undefined ? rest.cig_contract : before.cig_contract,
        rest.contract_kind !== undefined ? rest.contract_kind : before.contract_kind,
        next.closed,
      );
    }
    if (rest.cig_contract !== undefined) await this.assertCigAvailable(rest.cig_contract, id);
    const beforeSnapshot: Record<string, unknown> = { ...before };

    const result = await this.dataSource.transaction(async (manager) => {
      const entity = await this.repo.findOne({ where: { id } as never });
      if (!entity) throw new BadRequestException('elemento non trovato');
      Object.assign(entity, rest);
      if (userId !== undefined) entity.updated_by_user_id = userId;
      await manager.save(Contract, entity);

      if (utility_ids !== undefined) {
        await manager.delete(ContractUtility, { contract_id: id });
        if (utility_ids.length > 0) {
          const rows = utility_ids.map((utilityId) =>
            manager.create(ContractUtility, { contract_id: id, utility_id: utilityId }),
          );
          await manager.save(ContractUtility, rows);
        }
      }

      return manager.findOne(Contract, {
        where: { id },
        relations: toFindOptionsRelations<Contract>(this.relations),
      });
    });

    try {
      const changes = await this.diffFields(
        beforeSnapshot,
        result as unknown as Record<string, unknown>,
        rest as Record<string, unknown>,
      );
      await this.recordAudit(AuditAction.UPDATE, id, userId ?? result.updated_by_user_id, changes);
    } catch (error) {
      console.error(`[ContractsService] Errore durante il calcolo/registrazione audit`, error);
    }
    return result;
  }
}
