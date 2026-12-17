import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Utility } from './entity/utility.entity';
import { CreateUtilityDto } from './dto/create-utility.dto';
import { UpdateUtilityDto } from './dto/update-utility.dto';
import { SearchUtilityDto } from './dto/search-utility.dto';
import { ExpiryStatus } from './enum/ExpiryStatus.enum';
import { BaseService } from '@apis/shared/base.service';
import { Contract } from '@apis/contracts/entity/contract.entity';
import { DateHelper } from '@/helpers/date.helpers';
import { AuditAction } from '@apis/audit-log/entity/audit-log.entity';
import { Asset } from '@apis/asset/entity/asset.entity';
import { Plant } from '@apis/plants/entity/plant.entity';
import { ConsumptionRecalcService } from '@apis/utility-consumptions/consumption-recalc.service';
import { EstimateSource } from '@apis/utility-consumptions/enum/estimate-source.enum';
import { findMeterConflict } from './meter-number.helper';
import {
  AreraCategory,
  ARERA_NONE,
  GasUseCategory,
  isAreraCategoryAllowed,
} from './arera-category';
import { MeterClass, MeterReadingMode } from './meter-info';
import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import {
  costInfo,
  costStatusSql,
  inChargeSql,
  SupplyPending,
  supplyPending,
  SupplyPendingType,
} from './cost-status';
import {
  GrantUtilityDecisionValue,
  SupplyEventType,
} from '@apis/utility-supply/enum/supply-event-type.enum';
import { UtilitySupplyEvent } from '@apis/utility-supply/entity/utility-supply-event.entity';
import { maintenanceInfo, maintenanceStatusSql } from './maintenance-status';
import { SupplyReconcileService, romeDay } from '@apis/utility-supply/supply-reconcile.service';
import { dbDay } from '@/helpers/date.helpers';
import { GrantUtilityDecision } from '@apis/utility-supply/entity/grant-utility-decision.entity';
import { SupplyEventsService } from '@apis/utility-supply/supply-events.service';
import { CommitmentReconcileService } from '@apis/budget-commitments/commitment-reconcile.service';
import { UtilityType } from '@apis/utility-types/entity/utility_type.entity';
import {
  CURRENT_CONTRACT_FILTER,
  CURRENT_CONTRACT_ORDER,
  currentContractPairs,
} from './utility.sql';
import { nextContract } from './next-contract';
import { ChapterDerivationService } from '@apis/spending-destinations/chapter-derivation.service';
import { ChapterSource } from '@apis/spending-destinations/chapter-source.enum';

// Colonne scritte solo dalla riconciliazione dello storico (apis/utility-supply):
// mai dal payload di create/update, anche se un chiamante interno le passasse,
// e mai dall'entity caricata prima del save (riscriverebbe valori vecchi se
// una riconciliazione è passata nel frattempo).
const SUPPLY_OWNED_FIELDS = [
  'supply_active',
  'activated_on',
  'ceased_on',
  'transferred_to_third_party_id',
  'transferred_on',
  'cost_status',
  'pending_since',
] as const;

function withoutSupplyFields<T extends object>(dto: T): T {
  return stripSupplyFields({ ...dto });
}

// Sul posto: per l'entity caricata da salvare.
function stripSupplyFields<T extends object>(entity: T): T {
  for (const key of SUPPLY_OWNED_FIELDS) delete (entity as Record<string, unknown>)[key];
  return entity;
}

@Injectable()
export class UtilitiesService extends BaseService<Utility, CreateUtilityDto, UpdateUtilityDto> {
  private readonly logger = new Logger(UtilitiesService.name);
  protected readonly entityName = 'utilities';
  protected readonly relations = ['created_by', 'updated_by'];
  protected readonly systemOwnedColumns = SUPPLY_OWNED_FIELDS;

  constructor(
    @InjectRepository(Utility)
    protected readonly repo: Repository<Utility>,
    @InjectRepository(Asset)
    private readonly assetRepo: Repository<Asset>,
    private readonly recalc: ConsumptionRecalcService,
    @InjectRepository(Plant)
    private readonly plantRepo: Repository<Plant>,
    private readonly supplyReconcile: SupplyReconcileService,
    private readonly supplyEvents: SupplyEventsService,
    private readonly commitments: CommitmentReconcileService,
    @Optional() private readonly chapterDerivation?: ChapterDerivationService,
  ) {
    super();
  }

  private readonly MS_PER_DAY = 1000 * 60 * 60 * 24;

  getDaysToExpiry(expiryDate: Date | null): number | null {
    if (!expiryDate) {
      return null;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expiry = new Date(expiryDate);
    expiry.setHours(0, 0, 0, 0);

    return Math.floor((expiry.getTime() - today.getTime()) / this.MS_PER_DAY);
  }

  getExpiryStatus(expiryDate: Date | null): ExpiryStatus | null {
    const diffDays = this.getDaysToExpiry(expiryDate);

    if (diffDays === null) return null;
    if (diffDays < 0) return ExpiryStatus.EXPIRED;
    if (diffDays < 30) return ExpiryStatus.EXPIRING30;
    if (diffDays < 60) return ExpiryStatus.EXPIRING60;
    if (diffDays < 90) return ExpiryStatus.EXPIRING90;
    if (diffDays < 120) return ExpiryStatus.EXPIRING120;
    return ExpiryStatus.ACTIVE;
  }

  /**
   * Aggiunge alla query il JOIN (solo per filtri/WHERE, senza SELECT) verso
   * il "contratto corrente" dell'utenza: tra i contratti associati (via
   * contract_utilities), quello con supply_expiry_date nulla o >= oggi, il
   * più recente per supply_start_date in caso di più match — nessun campo
   * stato dedicato, calcolo a runtime. Stessa definizione (ROW_NUMBER +
   * rn = 1, tie-break deterministico) di `loadCurrentContracts` sotto: senza
   * rn = 1 un'utenza con 2+ contratti "correnti" contemporanei (caso normale
   * durante un rinnovo) farebbe match sui filtri con ENTRAMBI mentre la riga
   * mostrata in lista ne usa solo uno — drift filtro/proiezione, bug reale
   * trovato in review.
   *
   * NOTA: deliberatamente `leftJoin`/`innerJoin` (non `...AndSelect`) — un
   * join su `Contract` non raggiungibile da `Utility` tramite una relazione
   * reale (qui è correlato via una sotto-query, non una @ManyToOne/@OneToOne)
   * non viene idratato da TypeORM nell'albero dell'entity risultante quando
   * convivono altri join one-to-many nella stessa query (es.
   * asset.utilizerGrants) — verificato con
   * una chiamata reale all'endpoint: nessun errore SQL, ma
   * `utility.currentContract` restituiva sempre `undefined`. Il contratto
   * corrente va quindi risolto con una query separata (`loadCurrentContracts`,
   * rooted su `Contract` con le sue relazioni reali `supplier`/
   * `consipAgreement`, che idratano correttamente). Questo join resta solo
   * per poter scrivere `currentContract.colonna`/`currentConsipAgreement.colonna`
   * nelle WHERE (safeguard, filtri contratto, stato scadenza).
   */
  private joinCurrentContract(
    qb: ReturnType<typeof this.repo.createQueryBuilder>,
    options: { inner?: boolean } = {},
  ): void {
    const join = options.inner ? 'innerJoin' : 'leftJoin';

    qb.leftJoin(
      (subQb) =>
        subQb
          .subQuery()
          .select('ranked.utility_id', 'utility_id')
          .addSelect('ranked.contract_id', 'contract_id')
          .from(
            (rankedQb) =>
              rankedQb
                .subQuery()
                .select('cu.utility_id', 'utility_id')
                .addSelect('c.id', 'contract_id')
                .addSelect(
                  `ROW_NUMBER() OVER (PARTITION BY cu.utility_id ${CURRENT_CONTRACT_ORDER})`,
                  'rn',
                )
                .from('contract_utilities', 'cu')
                .innerJoin('contracts', 'c', 'c.id = cu.contract_id AND c.deleted = false')
                .where(CURRENT_CONTRACT_FILTER),
            'ranked',
          )
          .where('ranked.rn = 1'),
      'current_link',
      'current_link.utility_id = Utility.id',
    );
    (qb[join] as (...args: unknown[]) => unknown)(
      Contract,
      'currentContract',
      'currentContract.id = current_link.contract_id',
    );
    qb.leftJoin(
      'currentContract.consipAgreement',
      'currentConsipAgreement',
      'currentConsipAgreement.deleted = false',
    );
  }

  /**
   * Risolve, in una singola query batched, il contratto corrente di ciascuna
   * delle utenze passate (stessa definizione di `joinCurrentContract`), con
   * `supplier`/`consipAgreement` correttamente idratati (query rooted su
   * `Contract`, relazioni reali). Ritorna una mappa utility.id -> Contract.
   */
  private async loadCurrentContracts(utilityIds: number[]): Promise<Map<number, Contract>> {
    const result = new Map<number, Contract>();
    if (!utilityIds.length) {
      return result;
    }

    const pairs = await currentContractPairs(this.repo.manager, utilityIds);

    if (!pairs.length) {
      return result;
    }

    const contractRepo = this.repo.manager.getRepository(Contract);
    const contracts = await contractRepo.find({
      where: { id: In(pairs.map((pair) => pair.contract_id)) },
      relations: { supplier: true, consipAgreement: true },
    });
    const contractById = new Map(contracts.map((contract) => [contract.id, contract]));

    for (const pair of pairs) {
      const contract = contractById.get(pair.contract_id);
      if (contract) {
        result.set(pair.utility_id, contract);
      }
    }

    return result;
  }

  /**
   * Flatte i campi del contratto corrente sull'oggetto Utility restituito,
   * sotto i nomi legacy: compatibilità con frontend/dashboard che leggono
   * ancora quei campi direttamente da Utility (rimossi dallo schema nel
   * task successivo).
   */
  private withCurrentContractFields(
    utility: Utility,
    current: Contract | undefined,
    decisions?: Map<number, GrantUtilityDecisionValue | null>,
    pending?: SupplyPending | null,
  ): Utility {
    const next = nextContract(utility.contratti ?? [], current, romeDay(new Date()));
    return {
      ...utility,
      supplier: current?.supplier ?? null,
      // Fornitore che subentra (ordine già firmato che parte più avanti).
      next_supplier: next?.supplier ?? null,
      next_supply_start_date: next?.supply_start_date ?? null,
      next_contract_draft: next?.draft ?? false,
      supplier_id_fk: current?.supplier_id_fk ?? null,
      cig_contract: current?.cig_contract ?? null,
      consip_order: current?.consip_order ?? null,
      consip_agreement_id: current?.consip_agreement_id ?? null,
      consipAgreement: current?.consipAgreement ?? null,
      supply_start_date: current?.supply_start_date ?? null,
      supply_expiry_date: current?.supply_expiry_date ?? null,
      management_expiry_date: current?.management_expiry_date ?? null,
      takeover_termination_date: current?.takeover_termination_date ?? null,
      expiryStatus: this.getExpiryStatus(this.toDate(current?.supply_expiry_date ?? null)),
      utilityType: utility.utilityType ?? null,
      cost_info: costInfo(
        {
          ...utility,
          pending_since: dbDay(utility.pending_since),
          transferred_on: dbDay(utility.transferred_on),
          // findAll non carica le decisioni (N+1): grants vuoto.
          assets: decisions
            ? (utility.assets ?? []).map((a) => ({
                utilizerGrants: (a.utilizerGrants ?? []).map((g) => ({
                  ...g,
                  decision: decisions.get(g.id) ?? null,
                })),
              }))
            : [],
        },
        romeDay(new Date()),
      ),
      maintenance_info: maintenanceInfo(utility),
      supply_pending: pending ?? null,
    } as Utility;
  }

  async findAll(filters?: Partial<SearchUtilityDto>): Promise<Utility[]> {
    const qb = this.repo.createQueryBuilder('Utility');
    // Servono per mostrare "ultima modifica" nell'header del dialog aperto
    // dalla riga di tabella (che usa findAll(), non findOne()) — mancavano
    // qui, presenti solo in findOne().
    qb.leftJoinAndSelect('Utility.created_by', 'created_by');
    qb.leftJoinAndSelect('Utility.updated_by', 'updated_by');
    qb.leftJoinAndSelect('Utility.transferredTo', 'transferredTo');
    qb.leftJoinAndSelect('Utility.utilityType', 'utilityType', 'utilityType.deleted = false');
    qb.leftJoinAndSelect('Utility.assets', 'assets', 'assets.deleted = false');
    qb.leftJoinAndSelect('Utility.plants', 'plants', 'plants.deleted = false');
    qb.leftJoinAndSelect(
      'assets.utilizerGrants',
      'utilizerGrants',
      'utilizerGrants.deleted = false',
    );
    qb.leftJoinAndSelect('utilizerGrants.parties', 'grantParties', 'grantParties.deleted = false');
    qb.leftJoinAndSelect('Utility.budgetChapter', 'budgetChapter', 'budgetChapter.deleted = false');
    qb.leftJoinAndSelect('Utility.contratti', 'contratti', 'contratti.deleted = false');
    qb.leftJoinAndSelect(
      'contratti.supplier',
      'contrattiSupplier',
      'contrattiSupplier.deleted = false',
    );
    qb.leftJoinAndSelect(
      'contratti.consipAgreement',
      'contrattiConsipAgreement',
      'contrattiConsipAgreement.deleted = false',
    );

    this.joinCurrentContract(qb);

    qb.where('Utility.deleted = :deleted', { deleted: filters?.deleted ?? false });

    if (filters?.safeguard !== undefined && filters.safeguard !== null) {
      const safeguardValue = filters.safeguard.toString();
      qb.andWhere('currentConsipAgreement.safeguard = :safeguard_filter', {
        safeguard_filter: safeguardValue === 'true' || safeguardValue === '1' ? 1 : 0,
      });
    }

    // Sottoquery: l'elenco parti dei contratti resta completo.
    if (filters.party_id) {
      qb.andWhere(
        `Utility.id IN (SELECT ua.utility_id FROM utility_assets ua
           JOIN utilizer_grant_assets uga ON uga.asset_id = ua.asset_id
           JOIN utilizer_grant g ON g.id = uga.utilizer_grant_id AND g.deleted = false
           JOIN utilizer_grant_parties gp ON gp.utilizer_grant_id = g.id
           WHERE gp.third_party_id = :party_id)`,
        { party_id: filters.party_id },
      );
    }

    if (filters.utilityState) {
      this.applyUtilityStateFilter(qb, filters.utilityState);
    }

    // Campi ex-diretti su Utility, ora filtrati sul contratto corrente:
    // esclusi dal generico applyFilters e gestiti esplicitamente.
    const CONTRACT_FILTER_KEYS = [
      'supplier_id_fk',
      'cig_contract',
      'consip_order',
      'consip_agreement_id',
      'supply_start_date_range',
      'supply_expiry_date_range',
      'management_expiry_date_range',
      'takeover_termination_date_range',
    ];
    if (filters.supplier_id_fk) {
      qb.andWhere('currentContract.supplier_id_fk = :cf_supplier_id_fk', {
        cf_supplier_id_fk: filters.supplier_id_fk,
      });
    }
    if (filters.cig_contract) {
      qb.andWhere('currentContract.cig_contract LIKE :cf_cig_contract', {
        cf_cig_contract: `%${filters.cig_contract}%`,
      });
    }
    if (filters.consip_order) {
      qb.andWhere('currentContract.consip_order LIKE :cf_consip_order', {
        cf_consip_order: `%${filters.consip_order}%`,
      });
    }
    if (filters.consip_agreement_id) {
      qb.andWhere('currentContract.consip_agreement_id = :cf_consip_agreement_id', {
        cf_consip_agreement_id: filters.consip_agreement_id,
      });
    }
    if (filters.supply_start_date_range) {
      const [start, end] = filters.supply_start_date_range;
      if (start) {
        qb.andWhere('currentContract.supply_start_date >= :cf_supply_start_date_start', {
          cf_supply_start_date_start: DateHelper.dateOnly(start),
        });
      }
      if (end) {
        qb.andWhere('currentContract.supply_start_date <= :cf_supply_start_date_end', {
          cf_supply_start_date_end: DateHelper.dateOnly(end),
        });
      }
    }
    if (filters.supply_expiry_date_range) {
      const [start, end] = filters.supply_expiry_date_range;
      if (start) {
        qb.andWhere('currentContract.supply_expiry_date >= :cf_supply_expiry_date_start', {
          cf_supply_expiry_date_start: DateHelper.dateOnly(start),
        });
      }
      if (end) {
        qb.andWhere('currentContract.supply_expiry_date <= :cf_supply_expiry_date_end', {
          cf_supply_expiry_date_end: DateHelper.dateOnly(end),
        });
      }
    }
    if (filters.management_expiry_date_range) {
      const [start, end] = filters.management_expiry_date_range;
      if (start) {
        qb.andWhere('currentContract.management_expiry_date >= :cf_management_expiry_date_start', {
          cf_management_expiry_date_start: DateHelper.dateOnly(start),
        });
      }
      if (end) {
        qb.andWhere('currentContract.management_expiry_date <= :cf_management_expiry_date_end', {
          cf_management_expiry_date_end: DateHelper.dateOnly(end),
        });
      }
    }
    if (filters.takeover_termination_date_range) {
      const [start, end] = filters.takeover_termination_date_range;
      if (start) {
        qb.andWhere(
          'currentContract.takeover_termination_date >= :cf_takeover_termination_date_start',
          { cf_takeover_termination_date_start: DateHelper.dateOnly(start) },
        );
      }
      if (end) {
        qb.andWhere(
          'currentContract.takeover_termination_date <= :cf_takeover_termination_date_end',
          { cf_takeover_termination_date_end: DateHelper.dateOnly(end) },
        );
      }
    }

    // Filtro per immobile via sotto-query (solo WHERE): un secondo join
    // su assets per filtrare restringerebbe anche gli immobili idratati
    // nella risposta, mostrando solo quello filtrato invece di tutti.
    if (filters.asset_id) {
      qb.andWhere(
        'Utility.id IN (SELECT ua.utility_id FROM utility_assets ua WHERE ua.asset_id = :filter_asset_id)',
        { filter_asset_id: filters.asset_id },
      );
    }

    if (filters?.asset_function_ids?.length) {
      qb.andWhere(
        `Utility.id IN (SELECT ua.utility_id FROM utility_assets ua
           JOIN assets s ON s.id = ua.asset_id AND s.deleted = false
           WHERE s.function_id IN (:...asset_function_ids))`,
        { asset_function_ids: filters.asset_function_ids },
      );
    }
    if (filters?.plant_types?.length) {
      qb.andWhere(
        `Utility.id IN (SELECT up.utility_id FROM utility_plants up
           JOIN plants p ON p.id = up.plant_id AND p.deleted = false
           WHERE p.type IN (:...plant_types))`,
        { plant_types: filters.plant_types },
      );
    }
    if (filters?.grant_id) {
      qb.andWhere(
        `Utility.id IN (SELECT ua.utility_id FROM utility_assets ua
           JOIN assets a ON a.id = ua.asset_id AND a.deleted = false
           JOIN utilizer_grant_assets uga ON uga.asset_id = ua.asset_id
           WHERE uga.utilizer_grant_id = :grant_id)`,
        { grant_id: filters.grant_id },
      );
    }
    if (filters?.cost_status) {
      qb.andWhere(costStatusSql(filters.cost_status));
    }
    // «Fornitura attiva» come lo stato mostrato (decisione utente 2026-10-19):
    // sì = in carico al Comune, no = cessata; le volturate non sono né l'una
    // né l'altra (si trovano con «A carico di» Volturata/Da reintestare).
    if (filters?.supply_active === true) {
      qb.andWhere(inChargeSql('Utility'));
    } else if (filters?.supply_active === false) {
      qb.andWhere(
        '(Utility.supply_active = false AND Utility.transferred_to_third_party_id IS NULL)',
      );
    }
    if (filters?.maintenance_status) {
      qb.andWhere(maintenanceStatusSql(filters.maintenance_status));
    }

    if (filters?.arera_category) {
      if (filters.arera_category === ARERA_NONE) {
        qb.andWhere('Utility.arera_category IS NULL');
      } else {
        qb.andWhere('Utility.arera_category = :arera_category', {
          arera_category: filters.arera_category,
        });
      }
    }
    if (filters?.gas_use_category) {
      if (filters.gas_use_category === ARERA_NONE) {
        qb.andWhere('Utility.gas_use_category IS NULL');
      } else {
        qb.andWhere('Utility.gas_use_category = :gas_use_category', {
          gas_use_category: filters.gas_use_category,
        });
      }
    }
    for (const key of ['meter_class', 'meter_reading_mode'] as const) {
      const value = filters?.[key];
      if (!value) continue;
      if (value === ARERA_NONE) qb.andWhere(`Utility.${key} IS NULL`);
      else qb.andWhere(`Utility.${key} = :${key}`, { [key]: value });
    }
    if (filters?.disconnectable) {
      if (filters.disconnectable === 'unknown') {
        qb.andWhere('Utility.disconnectable IS NULL');
      } else {
        qb.andWhere('Utility.disconnectable = :disconnectable', {
          disconnectable: filters.disconnectable === 'true' ? 1 : 0,
        });
      }
    }

    this.applyFilters(qb, filters, 'Utility', [
      'deleted',
      'arera_category',
      'gas_use_category',
      'meter_class',
      'meter_reading_mode',
      'disconnectable',
      'asset_id',
      'asset_function_ids',
      'plant_types',
      'grant_id',
      'cost_status',
      'maintenance_status',
      'supply_active',
      'safeguard',
      'party_id',
      'id',
      'create_date',
      'update_date',
      'utilityState',
      ...CONTRACT_FILTER_KEYS,
    ]);

    const utilities = await qb.orderBy('Utility.id', 'ASC').getMany();
    const currentContracts = await this.loadCurrentContracts(utilities.map((u) => u.id));
    const pending = await this.loadSupplyPending(utilities.map((u) => u.id));

    return utilities.map((utility) =>
      this.withCurrentContractFields(
        utility,
        currentContracts.get(utility.id),
        undefined,
        pending.get(utility.id),
      ),
    );
  }

  private applyUtilityStateFilter(
    qb: ReturnType<typeof this.repo.createQueryBuilder>,
    utilityState: ExpiryStatus,
  ): void {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expiringDaysMap: Partial<Record<ExpiryStatus, number>> = {
      [ExpiryStatus.EXPIRING30]: 30,
      [ExpiryStatus.EXPIRING60]: 60,
      [ExpiryStatus.EXPIRING90]: 90,
      [ExpiryStatus.EXPIRING120]: 120,
    };

    const days = expiringDaysMap[utilityState] ?? null;

    if (utilityState === ExpiryStatus.EXPIRED) {
      qb.andWhere('currentContract.supply_expiry_date < :us_today', { us_today: today });
    } else if (utilityState === ExpiryStatus.ACTIVE) {
      const threshold = new Date(today);
      threshold.setDate(today.getDate() + 120);
      threshold.setHours(23, 59, 59, 999);
      qb.andWhere('currentContract.supply_expiry_date > :us_threshold', {
        us_threshold: threshold,
      });
    } else if (days !== null) {
      const threshold = new Date(today);
      threshold.setDate(today.getDate() + days);
      threshold.setHours(23, 59, 59, 999);
      qb.andWhere(
        'currentContract.supply_expiry_date >= :us_today AND currentContract.supply_expiry_date <= :us_threshold',
        { us_today: today, us_threshold: threshold },
      );
    }
  }

  private toDate(value: string | Date | null): Date | null {
    if (!value) {
      return null;
    }

    const date = value instanceof Date ? value : new Date(value);
    return isNaN(date.getTime()) ? null : date;
  }

  async findBySafeguard(): Promise<Utility[]> {
    const qb = this.repo.createQueryBuilder('Utility');
    this.joinCurrentContract(qb, { inner: true });
    qb.leftJoinAndSelect('Utility.transferredTo', 'transferredTo');
    qb.leftJoinAndSelect('Utility.utilityType', 'utilityType', 'utilityType.deleted = false');
    qb.leftJoinAndSelect('Utility.assets', 'assets', 'assets.deleted = false');
    qb.leftJoinAndSelect('Utility.plants', 'plants', 'plants.deleted = false');
    qb.leftJoinAndSelect(
      'assets.utilizerGrants',
      'utilizerGrants',
      'utilizerGrants.deleted = false',
    );
    qb.leftJoinAndSelect('utilizerGrants.parties', 'grantParties', 'grantParties.deleted = false');
    qb.leftJoinAndSelect('Utility.budgetChapter', 'budgetChapter', 'budgetChapter.deleted = false');
    qb.leftJoinAndSelect('Utility.contratti', 'contratti', 'contratti.deleted = false');
    qb.leftJoinAndSelect(
      'contratti.supplier',
      'contrattiSupplier',
      'contrattiSupplier.deleted = false',
    );
    qb.leftJoinAndSelect(
      'contratti.consipAgreement',
      'contrattiConsipAgreement',
      'contrattiConsipAgreement.deleted = false',
    );
    qb.where('Utility.deleted = :deleted', { deleted: false });
    qb.andWhere('currentConsipAgreement.safeguard = :safeguard', { safeguard: 1 });

    const utilities = await qb.orderBy('Utility.id', 'ASC').getMany();
    const currentContracts = await this.loadCurrentContracts(utilities.map((u) => u.id));
    const pending = await this.loadSupplyPending(utilities.map((u) => u.id));

    return utilities.map((utility) =>
      this.withCurrentContractFields(
        utility,
        currentContracts.get(utility.id),
        undefined,
        pending.get(utility.id),
      ),
    );
  }

  async findOne(id: number): Promise<Utility | null> {
    const qb = this.repo.createQueryBuilder('Utility');
    // Stessi join di findAll (immobili con concessioni): il dialog aperto da
    // un GET singolo deve mostrare le concessioni come quello aperto dalla riga.
    qb.leftJoinAndSelect('Utility.assets', 'assets', 'assets.deleted = false');
    qb.leftJoinAndSelect('Utility.plants', 'plants', 'plants.deleted = false');
    qb.leftJoinAndSelect(
      'assets.utilizerGrants',
      'utilizerGrants',
      'utilizerGrants.deleted = false',
    );
    qb.leftJoinAndSelect('utilizerGrants.parties', 'grantParties', 'grantParties.deleted = false');
    qb.leftJoinAndSelect('Utility.utilityType', 'utilityType', 'utilityType.deleted = false');
    qb.leftJoinAndSelect('Utility.budgetChapter', 'budgetChapter', 'budgetChapter.deleted = false');
    qb.leftJoinAndSelect('Utility.created_by', 'created_by');
    qb.leftJoinAndSelect('Utility.updated_by', 'updated_by');
    qb.leftJoinAndSelect('Utility.transferredTo', 'transferredTo');
    qb.leftJoinAndSelect('Utility.contratti', 'contratti', 'contratti.deleted = false');
    qb.leftJoinAndSelect(
      'contratti.supplier',
      'contrattiSupplier',
      'contrattiSupplier.deleted = false',
    );
    qb.leftJoinAndSelect(
      'contratti.consipAgreement',
      'contrattiConsipAgreement',
      'contrattiConsipAgreement.deleted = false',
    );

    this.joinCurrentContract(qb);

    qb.where('Utility.id = :id', { id });

    const utility = await qb.getOne();
    if (!utility) {
      return null;
    }

    const currentContracts = await this.loadCurrentContracts([utility.id]);
    const decisions = await this.loadDecisions(utility.id);
    const pending = await this.loadSupplyPending([utility.id]);
    return this.withCurrentContractFields(
      utility,
      currentContracts.get(utility.id),
      decisions,
      pending.get(utility.id),
    );
  }

  // Decisioni sui contratti: solo per la scheda (findAll evita l'N+1).
  private async loadDecisions(utilityId: number) {
    const rows = await this.repo.manager
      .getRepository(GrantUtilityDecision)
      .find({ where: { utility_id_fk: utilityId } });
    const decisions = new Map<number, GrantUtilityDecisionValue | null>();
    for (const r of rows) decisions.set(r.utilizer_grant_id_fk, r.decision);
    return decisions;
  }

  // Attivazioni e cessazioni richieste e non ancora avvenute, per utenza
  // (badge del tab «Fornitura»). Data = richiesta, altrimenti inserimento.
  private async loadSupplyPending(
    utilityIds: number[],
  ): Promise<Map<number, SupplyPending | null>> {
    const result = new Map<number, SupplyPending | null>();
    if (!utilityIds.length) return result;
    const rows = await this.repo.manager.getRepository(UtilitySupplyEvent).find({
      where: {
        utility_id_fk: In(utilityIds),
        type: In([SupplyEventType.ACTIVATION, SupplyEventType.CESSATION]),
        effective_on: IsNull(),
        cancelled_on: IsNull(),
        date_unknown: false,
        deleted: false,
      },
    });
    const byUtility = new Map<number, { type: SupplyPendingType; since: string }[]>();
    for (const r of rows ?? []) {
      const since = dbDay(r.requested_on) ?? romeDay(r.create_date);
      byUtility.set(r.utility_id_fk, [
        ...(byUtility.get(r.utility_id_fk) ?? []),
        { type: r.type as SupplyPendingType, since },
      ]);
    }
    const today = romeDay(new Date());
    for (const [id, requests] of byUtility) result.set(id, supplyPending(requests, today));
    return result;
  }

  // Stima annua inserita a mano: MANUAL con data (valida 12 mesi, poi la
  // sovrascrive lo storico); 0 = "nessuna stima manuale", torna a storico.
  private estimateFields(
    value: number,
  ): Pick<Utility, 'estimated_consumption_source' | 'estimated_consumption_set_at'> {
    return value > 0
      ? {
          estimated_consumption_source: EstimateSource.MANUAL,
          estimated_consumption_set_at: new Date(),
        }
      : { estimated_consumption_source: EstimateSource.NONE, estimated_consumption_set_at: null };
  }

  // POD/PDR/numero di linea unico tra le utenze non cancellate (anche cessate):
  // il messaggio lo dà questo controllo, l'indice UQ_utilities_code chiude la
  // corsa tra due salvataggi.
  private async assertCodeAvailable(
    code: string | null | undefined,
    utilityId: number | null,
  ): Promise<void> {
    if (!code) return;
    const qb = this.repo
      .createQueryBuilder('u')
      .where('u.deleted = false AND UPPER(TRIM(u.utility_id)) = UPPER(:code)', { code });
    if (utilityId !== null) qb.andWhere('u.id <> :utilityId', { utilityId });
    const conflict = await qb.getOne();
    if (conflict) {
      throw new BadRequestException(
        `Codice ${code} già usato da un'altra utenza (id ${conflict.id}): ogni POD, PDR o numero di linea può stare su una sola utenza.`,
      );
    }
  }

  private async assertMeterAvailable(
    meterNumber: string | null | undefined,
    utilityId: number | null,
  ): Promise<void> {
    const conflict = await findMeterConflict(this.repo, meterNumber, utilityId);
    if (conflict) {
      throw new BadRequestException(
        `Numero contatore ${meterNumber.trim()} già associato all'utenza ${conflict.utility_id}.`,
      );
    }
  }

  // La tipologia ARERA deve appartenere al tipo dell'utenza (luce/acqua/gas;
  // Internet nessuna); categoria d'uso e classe del contatore esistono solo
  // per il gas, il tipo di lettura per tutti tranne Internet.
  private async assertAreraCategory(
    utilityTypeId: number | null | undefined,
    category: AreraCategory | null | undefined,
    gasUse: GasUseCategory | null | undefined = null,
    meter: { meterClass?: MeterClass | null; readingMode?: MeterReadingMode | null } = {},
  ): Promise<void> {
    if (!category && !gasUse && !meter.meterClass && !meter.readingMode) return;
    const type = utilityTypeId
      ? await this.repo.manager.getRepository(UtilityType).findOne({
          select: { hard_type: true },
          where: { id: utilityTypeId },
        })
      : null;
    const hardType = type?.hard_type;
    if (category && (!hardType || !isAreraCategoryAllowed(hardType, category))) {
      throw new BadRequestException('Tipologia ARERA non valida per il tipo di utenza.');
    }
    if (gasUse && hardType !== HardTypeEnum.GAS) {
      throw new BadRequestException("Categoria d'uso ammessa solo per le utenze gas.");
    }
    if (meter.meterClass && hardType !== HardTypeEnum.GAS) {
      throw new BadRequestException('Classe del contatore ammessa solo per le utenze gas.');
    }
    if (meter.readingMode && (!hardType || hardType === HardTypeEnum.INTERNET)) {
      throw new BadRequestException(
        'Tipo di lettura del contatore non ammesso per questo tipo di utenza.',
      );
    }
  }

  // Destinazioni, collegamenti o capitoli cambiati: capitolo delle utenze ricalcolato.
  async create(dto: CreateUtilityDto, userId?: number): Promise<Utility> {
    const result = await this.createWithoutDerivation(dto, userId);
    await this.chapterDerivation?.requestAllSafe();
    return result;
  }

  private async createWithoutDerivation(dto: CreateUtilityDto, userId?: number): Promise<Utility> {
    const { asset_ids, plant_ids, initial_supply, ...rest } = withoutSupplyFields(dto);
    // Matricola salvata già normalizzata nei bordi (import Access: tab/NBSP).
    if (typeof rest.meter_number === 'string') rest.meter_number = rest.meter_number.trim();
    if (typeof rest.utility_id === 'string') rest.utility_id = rest.utility_id.trim();
    await this.assertCodeAvailable(rest.utility_id, null);
    await this.assertMeterAvailable(rest.meter_number, null);
    await this.assertAreraCategory(
      rest.utility_type_id_fk,
      rest.arera_category,
      rest.gas_use_category,
      { meterClass: rest.meter_class, readingMode: rest.meter_reading_mode },
    );
    const estimate = Number(rest.estimated_annual_consumption ?? 0);
    const assets = await this.resolveAssets(asset_ids ?? []);
    const plants = await this.resolvePlants(plant_ids ?? []);
    this.assertLinked(assets, plants);
    const newUtility = this.repo.create({
      ...rest,
      ...(estimate > 0 ? this.estimateFields(estimate) : {}),
      assets,
      plants,
      ...(userId !== undefined && { created_by_user_id: userId, updated_by_user_id: userId }),
    });

    let saved: Utility;
    try {
      saved = await this.repo.save(newUtility);
    } catch (error) {
      this.manageErrors(error, "Errore durante la creazione dell'Utenza");
    }
    // Riga iniziale dello storico (la crea e riconcilia in una transazione
    // propria, non componibile con questa): se fallisce l'utenza appena
    // creata si toglie, mai un'utenza senza storico.
    try {
      await this.supplyEvents.createInitial(
        saved.id,
        initial_supply ?? { active: true },
        userId ?? saved.updated_by_user_id,
      );
    } catch (error) {
      try {
        await this.repo.delete(saved.id);
      } catch (deleteError) {
        // Utenza rimasta senza storico: segnalarlo, ma rilanciare l'errore originale.
        this.logger.error(
          `Utenza ${saved.id} creata senza storico e non rimossa: creazione della riga iniziale e compensazione fallite`,
          deleteError as Error,
        );
      }
      throw error;
    }
    try {
      await this.recordAudit(AuditAction.CREATE, saved.id, userId ?? saved.updated_by_user_id, []);
    } catch (error) {
      this.manageErrors(error, "Errore durante la creazione dell'Utenza");
    }
    // Riletta dopo la riga iniziale: la riconciliazione aggiorna le colonne
    // di stato (supply_active, cost_status, …) che `saved` ha ancora vecchie.
    // L'utenza è già salvata: se la rilettura fallisce si restituisce `saved`
    // (un errore qui porterebbe l'utente a ricrearla, duplicata).
    try {
      const reloaded = await this.repo.findOne({
        where: { id: saved.id } as never,
        relations: { assets: true, plants: true },
      });
      return reloaded ?? saved;
    } catch (error) {
      this.logger.error(
        `Utenza ${saved.id} creata ma non riletta dopo la riconciliazione`,
        error as Error,
      );
      return saved;
    }
  }

  // Destinazioni, collegamenti o capitoli cambiati: capitolo delle utenze ricalcolato.
  async update(id: number, dto: UpdateUtilityDto, userId?: number): Promise<Utility> {
    const result = await this.updateWithoutDerivation(id, dto, userId);
    await this.chapterDerivation?.requestAllSafe();
    return result;
  }

  private async updateWithoutDerivation(
    id: number,
    dto: UpdateUtilityDto,
    userId?: number,
  ): Promise<Utility> {
    const { asset_ids, plant_ids, ...rest } = withoutSupplyFields(dto);
    // Matricola salvata già normalizzata nei bordi (import Access: tab/NBSP).
    if (typeof rest.meter_number === 'string') rest.meter_number = rest.meter_number.trim();
    if (typeof rest.utility_id === 'string') rest.utility_id = rest.utility_id.trim();
    if (rest.utility_id === '')
      throw new BadRequestException("Il codice dell'utenza è obbligatorio.");
    const assets = asset_ids !== undefined ? await this.resolveAssets(asset_ids) : undefined;
    const plants = plant_ids !== undefined ? await this.resolvePlants(plant_ids) : undefined;
    const linksChanged = assets !== undefined || plants !== undefined;

    const current = await this.repo.findOne({
      where: { id } as never,
      ...(linksChanged ? { relations: { assets: true, plants: true } } : {}),
    });
    if (!current) throw new BadRequestException('Utenza non trovata');
    // Capitolo ricavato dalla destinazione: non si cambia a mano. Il valore
    // inviato si ignora (la scheda aperta può averne uno superato da un
    // ricalcolo fatto nel frattempo, es. destinazione cambiata dall'immobile).
    if (current.chapter_source === ChapterSource.DERIVED) delete rest.budget_chapter_code_fk;
    // Valida se cambia la tipologia o il tipo: un cambio di tipo che lascia
    // la tipologia vecchia (non più ammessa) va rifiutato.
    if (
      rest.arera_category !== undefined ||
      rest.gas_use_category !== undefined ||
      rest.meter_class !== undefined ||
      rest.meter_reading_mode !== undefined ||
      rest.utility_type_id_fk !== undefined
    ) {
      await this.assertAreraCategory(
        rest.utility_type_id_fk ?? current.utility_type_id_fk,
        rest.arera_category !== undefined ? rest.arera_category : current.arera_category,
        rest.gas_use_category !== undefined ? rest.gas_use_category : current.gas_use_category,
        {
          meterClass: rest.meter_class !== undefined ? rest.meter_class : current.meter_class,
          readingMode:
            rest.meter_reading_mode !== undefined
              ? rest.meter_reading_mode
              : current.meter_reading_mode,
        },
      );
    }
    if (linksChanged) {
      // Il collegamento finale = quello inviato, altrimenti l'attuale.
      this.assertLinked(assets ?? current.assets ?? [], plants ?? current.plants ?? []);
    }

    if (
      rest.utility_id !== undefined &&
      rest.utility_id.toUpperCase() !== (current.utility_id ?? '').trim().toUpperCase()
    ) {
      await this.assertCodeAvailable(rest.utility_id, id);
    }

    const normalizeMeter = (m?: string | null) => (m ?? '').trim().toLowerCase();
    if (
      rest.meter_number !== undefined &&
      normalizeMeter(rest.meter_number) !== normalizeMeter(current.meter_number)
    ) {
      await this.assertMeterAvailable(rest.meter_number, id);
    }

    // Confronto numerico: il valore persistito è una stringa decimal
    // ("1200.00"), il form manda un number — senza Number() ogni salvataggio
    // del dialog marcherebbe la stima come manuale.
    let estimateReset = false;
    const payload: Record<string, unknown> = { ...rest };
    if (
      rest.estimated_annual_consumption !== undefined &&
      rest.estimated_annual_consumption !== null &&
      Number(rest.estimated_annual_consumption) !== Number(current.estimated_annual_consumption)
    ) {
      const value = Number(rest.estimated_annual_consumption);
      Object.assign(payload, this.estimateFields(value));
      estimateReset = value === 0;
    }

    // Le righe automatiche prendono il capitolo dell'utenza: vanno riassegnate.
    // Confronto prima di super.update, che aggiorna l'entity letta.
    const chapterChanged =
      rest.budget_chapter_code_fk !== undefined &&
      (rest.budget_chapter_code_fk ?? null) !== (current.budget_chapter_code_fk ?? null);
    await super.update(id, payload as UpdateUtilityDto, userId);

    if (estimateReset) {
      await this.recalc.recalcUtility(id);
    }

    if (chapterChanged) await this.commitments.reconcileUtilities([id]);

    if (linksChanged) {
      // repo.findOne diretto (non this.findOne, che proietta i campi del
      // contratto corrente — vedi remove()).
      const entity = await this.repo.findOne({
        where: { id } as never,
        relations: { assets: true, plants: true },
      });
      const beforeAssets = [...(entity.assets ?? [])];
      const beforePlants = [...(entity.plants ?? [])];
      if (assets !== undefined) entity.assets = assets;
      if (plants !== undefined) entity.plants = plants;
      await this.repo.save(stripSupplyFields(entity));
      // asset_ids/plant_ids escono dal DTO prima di super.update, quindi
      // BaseService non li vede nel diff: audit esplicito dei collegamenti.
      const auditUser = userId ?? entity.updated_by_user_id;
      if (assets !== undefined) await this.recordAssetsChange(id, beforeAssets, assets, auditUser);
      if (plants !== undefined) await this.recordPlantsChange(id, beforePlants, plants, auditUser);
      // Cambiano gli immobili (insiemi, non ordine): cambia la copertura dei contratti.
      if (assets !== undefined) {
        const key = (list: Asset[]) =>
          list
            .map((a) => a.id)
            .sort((x, y) => x - y)
            .join(',');
        if (key(beforeAssets) !== key(assets))
          await this.supplyReconcile.reconcileManySafe([id], userId);
      }
    }

    return this.findOne(id);
  }

  private async recordAssetsChange(
    id: number,
    before: Asset[],
    after: Asset[],
    userId: number | undefined,
  ): Promise<void> {
    const ids = (list: Asset[]) => list.map((a) => a.id).sort((x, y) => x - y);
    const oldIds = ids(before);
    const newIds = ids(after);
    if (oldIds.join(',') === newIds.join(',')) return;
    const newAssets = await this.assetRepo.find({ where: { id: In(newIds) } });
    const names = (list: Asset[], order: number[]) =>
      order
        .map((assetId) => list.find((a) => a.id === assetId)?.asset_name ?? `#${assetId}`)
        .join(', ');
    await this.recordAudit(AuditAction.UPDATE, id, userId, [
      {
        fieldName: 'asset_ids',
        oldValue: oldIds.join(','),
        newValue: newIds.join(','),
        oldLabel: names(before, oldIds),
        newLabel: names(newAssets, newIds),
      },
    ]);
  }

  private async recordPlantsChange(
    id: number,
    before: Plant[],
    after: Plant[],
    userId: number | undefined,
  ): Promise<void> {
    const ids = (list: Plant[]) => list.map((p) => p.id).sort((x, y) => x - y);
    const oldIds = ids(before);
    const newIds = ids(after);
    if (oldIds.join(',') === newIds.join(',')) return;
    const newPlants = newIds.length ? await this.plantRepo.find({ where: { id: In(newIds) } }) : [];
    const names = (list: Plant[], order: number[]) =>
      order.map((plantId) => list.find((p) => p.id === plantId)?.code ?? `#${plantId}`).join(', ');
    await this.recordAudit(AuditAction.UPDATE, id, userId, [
      {
        fieldName: 'plant_ids',
        oldValue: oldIds.join(','),
        newValue: newIds.join(','),
        oldLabel: names(before, oldIds),
        newLabel: names(newPlants, newIds),
      },
    ]);
  }

  // Un'utenza serve almeno un immobile o un impianto (fontana, punto luce…).
  private assertLinked(assets: unknown[], plants: unknown[]): void {
    if (assets.length + plants.length === 0) {
      throw new BadRequestException(
        "Un'utenza deve essere collegata ad almeno un immobile o un impianto.",
      );
    }
  }

  private async resolvePlants(plantIds: number[]): Promise<Plant[]> {
    const ids = [...new Set(plantIds)];
    if (ids.length === 0) return [];
    const found = await this.plantRepo.count({ where: { id: In(ids), deleted: false } });
    if (found !== ids.length) {
      throw new BadRequestException(
        'Uno o più impianti associati non esistono o sono stati eliminati.',
      );
    }
    return ids.map((plantId) => ({ id: plantId }) as Plant);
  }

  // Deduplica e verifica che ogni immobile esista e non sia cancellato,
  // altrimenti 400 (niente righe orfane in utility_assets).
  private async resolveAssets(assetIds: number[]): Promise<Asset[]> {
    const ids = [...new Set(assetIds)];
    if (ids.length === 0) return [];
    const found = await this.assetRepo.count({ where: { id: In(ids), deleted: false } });
    if (found !== ids.length) {
      throw new BadRequestException(
        'Uno o più immobili associati non esistono o sono stati eliminati.',
      );
    }
    return ids.map((assetId) => ({ id: assetId }) as Asset);
  }

  // Destinazioni, collegamenti o capitoli cambiati: capitolo delle utenze ricalcolato.
  async remove(id: number, updatedByUserId: number): Promise<void> {
    await this.removeWithoutDerivation(id, updatedByUserId);
    await this.chapterDerivation?.requestAllSafe();
  }

  private async removeWithoutDerivation(id: number, updatedByUserId: number): Promise<void> {
    // Nota: usa repo.findOne diretto (non this.findOne, che ora restituisce
    // un oggetto "appiattito" con i campi del contratto corrente) per non
    // rischiare di persistere quei valori derivati sulle colonne dirette di
    // Utility ancora presenti in questo task (es. supplier_id_fk).
    const entity = await this.repo.findOne({ where: { id } as never });
    if (!entity) throw new BadRequestException('Utenza non trovata');

    entity.deleted = true;
    entity.updated_by_user_id = updatedByUserId;
    await this.repo.save(stripSupplyFields(entity));
    await this.recordAudit(AuditAction.DELETE, id, updatedByUserId, []);
  }
}
