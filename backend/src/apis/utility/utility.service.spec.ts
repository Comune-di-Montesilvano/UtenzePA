import { BadRequestException, HttpException, Logger } from '@nestjs/common';
import { BaseService } from '@apis/shared/base.service';
import { UtilitiesService } from './utility.service';
import { Utility } from './entity/utility.entity';
import { UtilityType } from '@apis/utility-types/entity/utility_type.entity';
import { ExpiryStatus } from './enum/ExpiryStatus.enum';
import { CostStatus, costStatusSql, inChargeSql } from './cost-status';
import { MaintenanceStatus, maintenanceStatusSql } from './maintenance-status';

function daysFromToday(days: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}

function dateStrFromToday(days: number): string {
  return daysFromToday(days).toISOString().slice(0, 10);
}

describe('UtilitiesService', () => {
  let service: UtilitiesService;
  let repo: {
    createQueryBuilder: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    manager: {
      query: jest.Mock;
      getRepository: jest.Mock;
    };
  };
  let qb: {
    leftJoin: jest.Mock;
    leftJoinAndSelect: jest.Mock;
    innerJoin: jest.Mock;
    innerJoinAndSelect: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    orderBy: jest.Mock;
    getMany: jest.Mock;
    getOne: jest.Mock;
  };
  let contractRepo: { find: jest.Mock };
  let typeRepo: { findOne: jest.Mock };
  let assetRepo: { count: jest.Mock; find: jest.Mock };
  let plantRepo: { count: jest.Mock; find: jest.Mock };
  let recalc: { recalcUtility: jest.Mock };
  let supplyReconcile: { reconcileManySafe: jest.Mock };
  let commitments: { reconcileUtilities: jest.Mock };
  let supplyEvents: { createInitial: jest.Mock };

  beforeEach(() => {
    qb = {
      leftJoin: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      innerJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
      getOne: jest.fn().mockResolvedValue(null),
    };
    contractRepo = {
      find: jest.fn().mockResolvedValue([]),
    };
    typeRepo = { findOne: jest.fn().mockResolvedValue(null) };
    repo = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
      findOne: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn(async (data) => data),
      update: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
      manager: {
        // nessun contratto corrente per default: niente coppie utility/contratto
        query: jest.fn().mockResolvedValue([]),
        getRepository: jest.fn((entity: unknown) =>
          entity === UtilityType ? typeRepo : contractRepo,
        ),
      },
    };
    assetRepo = { count: jest.fn().mockResolvedValue(1), find: jest.fn().mockResolvedValue([]) };
    recalc = { recalcUtility: jest.fn().mockResolvedValue(undefined) };
    plantRepo = { count: jest.fn().mockResolvedValue(1), find: jest.fn().mockResolvedValue([]) };
    supplyReconcile = { reconcileManySafe: jest.fn().mockResolvedValue(undefined) };
    supplyEvents = { createInitial: jest.fn().mockResolvedValue({ id: 1 }) };
    commitments = { reconcileUtilities: jest.fn().mockResolvedValue(undefined) };
    service = new UtilitiesService(
      repo as never,
      assetRepo as never,
      recalc as never,
      plantRepo as never,
      supplyReconcile as never,
      supplyEvents as never,
      commitments as never,
    );
  });

  describe('getDaysToExpiry', () => {
    it('restituisce null se non è fornita una data di scadenza', () => {
      expect(service.getDaysToExpiry(null)).toBeNull();
    });

    it('calcola correttamente i giorni mancanti alla scadenza', () => {
      expect(service.getDaysToExpiry(daysFromToday(10))).toBe(10);
    });

    it('calcola un numero negativo per una data già scaduta', () => {
      expect(service.getDaysToExpiry(daysFromToday(-5))).toBe(-5);
    });
  });

  describe('getExpiryStatus', () => {
    it('restituisce null se non è fornita una data di scadenza', () => {
      expect(service.getExpiryStatus(null)).toBeNull();
    });

    it('restituisce EXPIRED se la scadenza è nel passato', () => {
      expect(service.getExpiryStatus(daysFromToday(-1))).toBe(ExpiryStatus.EXPIRED);
    });

    it('restituisce EXPIRING30 al confine inferiore (0 giorni)', () => {
      expect(service.getExpiryStatus(daysFromToday(0))).toBe(ExpiryStatus.EXPIRING30);
    });

    it('restituisce EXPIRING30 al confine superiore (29 giorni)', () => {
      expect(service.getExpiryStatus(daysFromToday(29))).toBe(ExpiryStatus.EXPIRING30);
    });

    it('restituisce EXPIRING60 al confine inferiore (30 giorni)', () => {
      expect(service.getExpiryStatus(daysFromToday(30))).toBe(ExpiryStatus.EXPIRING60);
    });

    it('restituisce EXPIRING60 al confine superiore (59 giorni)', () => {
      expect(service.getExpiryStatus(daysFromToday(59))).toBe(ExpiryStatus.EXPIRING60);
    });

    it('restituisce EXPIRING90 al confine inferiore (60 giorni)', () => {
      expect(service.getExpiryStatus(daysFromToday(60))).toBe(ExpiryStatus.EXPIRING90);
    });

    it('restituisce EXPIRING90 al confine superiore (89 giorni)', () => {
      expect(service.getExpiryStatus(daysFromToday(89))).toBe(ExpiryStatus.EXPIRING90);
    });

    it('restituisce EXPIRING120 al confine inferiore (90 giorni)', () => {
      expect(service.getExpiryStatus(daysFromToday(90))).toBe(ExpiryStatus.EXPIRING120);
    });

    it('restituisce EXPIRING120 al confine superiore (119 giorni)', () => {
      expect(service.getExpiryStatus(daysFromToday(119))).toBe(ExpiryStatus.EXPIRING120);
    });

    it('restituisce ACTIVE da 120 giorni in poi', () => {
      expect(service.getExpiryStatus(daysFromToday(120))).toBe(ExpiryStatus.ACTIVE);
    });
  });

  describe('findAll', () => {
    it('filtra le sole utenze non cancellate di default, fa i join principali e il join (solo filtro) sul contratto corrente', async () => {
      await service.findAll({} as never);

      expect(qb.where).toHaveBeenCalledWith('Utility.deleted = :deleted', { deleted: false });
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith(
        'Utility.utilityType',
        'utilityType',
        'utilityType.deleted = false',
      );
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith(
        'Utility.assets',
        'assets',
        'assets.deleted = false',
      );
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith(
        'assets.utilizerGrants',
        'utilizerGrants',
        'utilizerGrants.deleted = false',
      );
      // join correlato verso il contratto corrente (solo per WHERE, niente AndSelect:
      // non idratabile da TypeORM insieme agli altri join one-to-many della query)
      expect(qb.leftJoin).toHaveBeenCalledWith(
        expect.any(Function),
        'current_link',
        'current_link.utility_id = Utility.id',
      );
      expect(qb.leftJoin).toHaveBeenCalledWith(
        expect.anything(),
        'currentContract',
        'currentContract.id = current_link.contract_id',
      );
      expect(qb.leftJoin).toHaveBeenCalledWith(
        'currentContract.consipAgreement',
        'currentConsipAgreement',
        'currentConsipAgreement.deleted = false',
      );
      expect(qb.leftJoinAndSelect).not.toHaveBeenCalledWith(
        expect.anything(),
        'currentContract',
        expect.anything(),
      );
    });

    it('applica il filtro safeguard sul consipAgreement del contratto corrente, convertendolo in 1/0', async () => {
      await service.findAll({ safeguard: true } as never);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentConsipAgreement.safeguard = :safeguard_filter',
        { safeguard_filter: 1 },
      );
    });

    it('non carica più aggregati né costi a carico', async () => {
      await service.findAll({} as never);
      const joins = qb.leftJoinAndSelect.mock.calls.map((c) => String(c[0]));
      expect(joins).not.toContain('Utility.utilityAggregator');
      expect(joins).not.toContain('Utility.costsBorneBy');
    });

    it('filtro per funzione immobile con sotto-query', async () => {
      await service.findAll({ asset_function_ids: [3, 5] } as never);
      const call = qb.andWhere.mock.calls.find((c) =>
        String(c[0]).includes('s.function_id IN (:...asset_function_ids)'),
      );
      expect(call?.[1]).toEqual({ asset_function_ids: [3, 5] });
      expect(String(call?.[0])).toContain('s.deleted = false');
    });

    it('filtro per tipo impianto con sotto-query', async () => {
      await service.findAll({ plant_types: ['FOUNTAIN'] } as never);
      const call = qb.andWhere.mock.calls.find((c) =>
        String(c[0]).includes('p.type IN (:...plant_types)'),
      );
      expect(call?.[1]).toEqual({ plant_types: ['FOUNTAIN'] });
      expect(String(call?.[0])).toContain('p.deleted = false');
    });

    it('filtro fornitura attiva: sì = in carico al Comune, no = cessata non volturata', async () => {
      await service.findAll({ supply_active: true } as never);
      expect(qb.andWhere).toHaveBeenCalledWith(inChargeSql('Utility'));
      qb.andWhere.mockClear();
      await service.findAll({ supply_active: false } as never);
      expect(qb.andWhere).toHaveBeenCalledWith(
        '(Utility.supply_active = false AND Utility.transferred_to_third_party_id IS NULL)',
      );
      expect(
        qb.andWhere.mock.calls.some((c) => /supply_active = :supply_active/.test(String(c[0]))),
      ).toBe(false);
    });

    it('filtro a carico di usa costStatusSql', async () => {
      await service.findAll({ cost_status: 'TO_TRANSFER' } as never);
      expect(qb.andWhere).toHaveBeenCalledWith(costStatusSql(CostStatus.TO_TRANSFER));
    });

    it('filtro manutenzione usa maintenanceStatusSql', async () => {
      await service.findAll({ maintenance_status: 'SUPPLIER' } as never);
      expect(qb.andWhere).toHaveBeenCalledWith(maintenanceStatusSql(MaintenanceStatus.SUPPLIER));
    });

    it('filtro per contratto immobiliare con sotto-query', async () => {
      await service.findAll({ grant_id: 12 } as never);
      const call = qb.andWhere.mock.calls.find((c) =>
        String(c[0]).includes('uga.utilizer_grant_id = :grant_id'),
      );
      expect(call?.[1]).toEqual({ grant_id: 12 });
    });

    it('filtro per contratto immobiliare: esclude gli immobili eliminati', async () => {
      await service.findAll({ grant_id: 12 } as never);
      const call = qb.andWhere.mock.calls.find((c) =>
        String(c[0]).includes('uga.utilizer_grant_id = :grant_id'),
      );
      expect(String(call?.[0])).toMatch(
        /JOIN assets a ON a\.id = ua\.asset_id AND a\.deleted = false/,
      );
    });

    it('liste vuote: nessun filtro', async () => {
      await service.findAll({ asset_function_ids: [], plant_types: [] } as never);
      const sql = qb.andWhere.mock.calls.map((c) => String(c[0])).join(' ');
      expect(sql).not.toContain('function_id');
      expect(sql).not.toContain('p.type');
    });

    it('filtro per parte con sottoquery (elenco parti completo)', async () => {
      await service.findAll({ party_id: 3 } as never);

      const call = qb.andWhere.mock.calls.find((c) =>
        String(c[0]).includes('gp.third_party_id = :party_id'),
      );
      expect(call?.[1]).toEqual({ party_id: 3 });
    });

    it('applica il filtro sullo stato EXPIRED sul contratto corrente', async () => {
      await service.findAll({ utilityState: ExpiryStatus.EXPIRED } as never);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.supply_expiry_date < :us_today',
        expect.objectContaining({ us_today: expect.any(Date) }),
      );
    });

    it('applica i filtri ex-diretti su Utility (fornitore, CIG, ordine) sul contratto corrente', async () => {
      await service.findAll({
        supplier_id_fk: 7,
        cig_contract: 'ABC',
        consip_order: 'CONSIP1',
        consip_agreement_id: 9,
      } as never);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.supplier_id_fk = :cf_supplier_id_fk',
        { cf_supplier_id_fk: 7 },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.cig_contract LIKE :cf_cig_contract',
        {
          cf_cig_contract: '%ABC%',
        },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.consip_order LIKE :cf_consip_order',
        { cf_consip_order: '%CONSIP1%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.consip_agreement_id = :cf_consip_agreement_id',
        { cf_consip_agreement_id: 9 },
      );
    });

    it('applica il filtro su supply_expiry_date_range sul contratto corrente, normalizzando le date ISO complete a YYYY-MM-DD', async () => {
      await service.findAll({
        supply_expiry_date_range: ['2026-01-01T00:00:00.000Z', '2026-12-31T23:59:59.999Z'],
      } as never);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.supply_expiry_date >= :cf_supply_expiry_date_start',
        { cf_supply_expiry_date_start: '2026-01-01' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.supply_expiry_date <= :cf_supply_expiry_date_end',
        { cf_supply_expiry_date_end: '2026-12-31' },
      );
    });

    it('applica il filtro su supply_start_date_range sul contratto corrente, normalizzando le date ISO complete a YYYY-MM-DD', async () => {
      await service.findAll({
        supply_start_date_range: ['2026-02-01T00:00:00.000Z', '2026-11-30T23:59:59.999Z'],
      } as never);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.supply_start_date >= :cf_supply_start_date_start',
        { cf_supply_start_date_start: '2026-02-01' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.supply_start_date <= :cf_supply_start_date_end',
        { cf_supply_start_date_end: '2026-11-30' },
      );
    });

    it('applica il filtro su management_expiry_date_range sul contratto corrente, normalizzando le date ISO complete a YYYY-MM-DD', async () => {
      await service.findAll({
        management_expiry_date_range: ['2026-03-01T00:00:00.000Z', '2026-10-31T23:59:59.999Z'],
      } as never);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.management_expiry_date >= :cf_management_expiry_date_start',
        { cf_management_expiry_date_start: '2026-03-01' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.management_expiry_date <= :cf_management_expiry_date_end',
        { cf_management_expiry_date_end: '2026-10-31' },
      );
    });

    it('applica il filtro su takeover_termination_date_range sul contratto corrente, normalizzando le date ISO complete a YYYY-MM-DD', async () => {
      await service.findAll({
        takeover_termination_date_range: ['2026-04-01T00:00:00.000Z', '2026-09-30T23:59:59.999Z'],
      } as never);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.takeover_termination_date >= :cf_takeover_termination_date_start',
        { cf_takeover_termination_date_start: '2026-04-01' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'currentContract.takeover_termination_date <= :cf_takeover_termination_date_end',
        { cf_takeover_termination_date_end: '2026-09-30' },
      );
    });

    it('aggiunge cost_info dalla colonna salvata, senza contratti, e carica il soggetto della voltura', async () => {
      qb.getMany.mockResolvedValue([
        {
          id: 1,
          cost_status: 'TO_TRANSFER',
          pending_since: '2020-01-01',
          assets: [
            { utilizerGrants: [{ id: 7, deleted: false, status: 'ACTIVE', direction: 'ACTIVE' }] },
          ],
        },
        {
          id: 2,
          cost_status: 'TRANSFERRED',
          transferred_to_third_party_id: 3,
          transferredTo: { id: 3, type: 'LEGAL', company_name: 'Alfa Srl' },
          transferred_on: '2026-05-01',
          assets: [],
        },
      ]);

      const result = (await service.findAll({} as never)) as unknown as {
        cost_info: {
          status: string;
          grants: unknown[];
          pending: { type: string } | null;
          holder: { name: string } | null;
        };
      }[];

      expect(result[0].cost_info.status).toBe('TO_TRANSFER');
      expect(result[0].cost_info.grants).toEqual([]);
      expect(result[0].cost_info.pending?.type).toBe('TRANSFER');
      expect(result[1].cost_info.status).toBe('TRANSFERRED');
      expect(result[1].cost_info.holder?.name).toBe('Alfa Srl');
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('Utility.transferredTo', 'transferredTo');
    });

    it('aggiunge maintenance_info dai contratti di fornitura', async () => {
      qb.getMany.mockResolvedValue([
        {
          id: 1,
          assets: [],
          contratti: [
            {
              id: 4,
              deleted: false,
              closed: false,
              maintenance_included: true,
              supplier: { id: 9, type: 'LEGAL', company_name: 'Luce Spa', deleted: false },
            },
          ],
        },
        { id: 2, assets: [], contratti: [] },
      ]);

      const result = (await service.findAll({} as never)) as unknown as {
        maintenance_info: unknown;
      }[];

      expect(result[0].maintenance_info).toEqual({
        status: 'SUPPLIER',
        contracts: [{ id: 4, name: 'Luce Spa' }],
        parties: [],
      });
      expect(result[1].maintenance_info).toEqual({ status: 'COMUNE', contracts: [], parties: [] });
    });

    it('risolve il contratto corrente in una query batched separata e proietta i campi legacy', async () => {
      const utility = {
        id: 1,
        utilityType: null,
        security_deposit: '306.96',
      } as unknown as Utility;
      qb.getMany.mockResolvedValue([utility]);
      repo.manager.query.mockResolvedValue([{ utility_id: 1, contract_id: 50 }]);
      contractRepo.find.mockResolvedValue([
        {
          id: 50,
          supplier: { id: 4, name: 'Fornitore SPA' },
          supplier_id_fk: 4,
          cig_contract: 'CIG1',
          consip_order: 'CONSIP1',
          consip_agreement_id: 9,
          consipAgreement: { id: 9, safeguard: true },
          supply_start_date: '2026-01-01',
          supply_expiry_date: dateStrFromToday(10),
          management_expiry_date: '2027-01-01',
          takeover_termination_date: '2027-02-01',
        },
      ]);

      const result = await service.findAll({} as never);

      expect(qb.orderBy).toHaveBeenCalledWith('Utility.id', 'ASC');
      expect(repo.manager.query).toHaveBeenCalledWith(expect.stringContaining('ROW_NUMBER()'), [
        [1],
      ]);
      // Un contratto chiuso non è mai "corrente", qualunque siano le date.
      expect(repo.manager.query).toHaveBeenCalledWith(expect.stringContaining('c.closed = false'), [
        [1],
      ]);
      // Un contratto che parte in futuro non scavalca quello in corso.
      expect(repo.manager.query).toHaveBeenCalledWith(
        expect.stringContaining(
          'ORDER BY (c.supply_start_date IS NOT NULL AND c.supply_start_date > CURRENT_DATE), c.supply_start_date DESC, c.id DESC',
        ),
        [[1]],
      );
      expect(qb.leftJoin).toHaveBeenCalledWith(
        expect.any(Function),
        'current_link',
        expect.any(String),
      );
      expect(contractRepo.find).toHaveBeenCalledWith({
        where: { id: expect.anything() },
        relations: { supplier: true, consipAgreement: true },
      });
      expect(result).toHaveLength(1);
      const enriched = result[0] as unknown as {
        expiryStatus: ExpiryStatus;
        supplier: unknown;
        supplier_id_fk: number;
        cig_contract: string;
        security_deposit: number;
      };
      expect(enriched.expiryStatus).toBe(ExpiryStatus.EXPIRING30);
      expect(enriched).not.toHaveProperty('aggregator');
      expect(enriched.supplier).toEqual({ id: 4, name: 'Fornitore SPA' });
      expect(enriched.supplier_id_fk).toBe(4);
      expect(enriched.cig_contract).toBe('CIG1');
      // Deposito cauzionale dell'utenza (per punto di fornitura), non del contratto.
      expect(enriched.security_deposit).toBe('306.96');
    });

    it('proietta i campi legacy a null/0 quando non esiste un contratto corrente', async () => {
      const utility = { id: 1, utilityType: null, security_deposit: '15.75' } as unknown as Utility;
      qb.getMany.mockResolvedValue([utility]);
      // repo.manager.query di default risolve [] (nessuna coppia utility/contratto)

      const result = await service.findAll({} as never);

      const enriched = result[0] as unknown as {
        expiryStatus: ExpiryStatus | null;
        supplier: unknown;
        supply_expiry_date: unknown;
        security_deposit: number;
      };
      expect(enriched.expiryStatus).toBeNull();
      expect(enriched.supplier).toBeNull();
      expect(enriched.supply_expiry_date).toBeNull();
      expect(enriched.security_deposit).toBe('15.75');
    });

    it('non interroga il contratto corrente se non ci sono utenze', async () => {
      qb.getMany.mockResolvedValue([]);

      await service.findAll({} as never);

      expect(repo.manager.query).not.toHaveBeenCalled();
    });
  });

  describe('findBySafeguard', () => {
    it('filtra le utenze con convenzione Consip in safeguard sul contratto corrente tramite inner join', async () => {
      await service.findBySafeguard();

      expect(qb.innerJoin).toHaveBeenCalledWith(
        expect.anything(),
        'currentContract',
        'currentContract.id = current_link.contract_id',
      );
      expect(qb.where).toHaveBeenCalledWith('Utility.deleted = :deleted', { deleted: false });
      expect(qb.andWhere).toHaveBeenCalledWith('currentConsipAgreement.safeguard = :safeguard', {
        safeguard: 1,
      });
    });

    it('arricchisce il risultato con expiryStatus dal contratto corrente', async () => {
      const utility = { id: 1, utilityType: null } as unknown as Utility;
      qb.getMany.mockResolvedValue([utility]);
      repo.manager.query.mockResolvedValue([{ utility_id: 1, contract_id: 50 }]);
      contractRepo.find.mockResolvedValue([{ id: 50, supply_expiry_date: dateStrFromToday(-1) }]);

      const result = await service.findBySafeguard();

      expect((result[0] as unknown as { expiryStatus: ExpiryStatus }).expiryStatus).toBe(
        ExpiryStatus.EXPIRED,
      );
    });
  });

  describe('findOne', () => {
    it('interroga con query builder, risolve il contratto corrente e proietta i campi legacy', async () => {
      const utility = { id: 1, utilityType: null } as unknown as Utility;
      qb.getOne.mockResolvedValue(utility);
      repo.manager.query.mockResolvedValue([{ utility_id: 1, contract_id: 50 }]);
      contractRepo.find.mockResolvedValue([
        { id: 50, supplier: { id: 4 }, supply_expiry_date: dateStrFromToday(5) },
      ]);

      const result = await service.findOne(1);

      expect(qb.where).toHaveBeenCalledWith('Utility.id = :id', { id: 1 });
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith(
        'Utility.contratti',
        'contratti',
        'contratti.deleted = false',
      );
      expect(repo.manager.query).toHaveBeenCalledWith(expect.stringContaining('ROW_NUMBER()'), [
        [1],
      ]);
      expect((result as unknown as { supplier: unknown }).supplier).toEqual({ id: 4 });
      expect((result as unknown as { expiryStatus: ExpiryStatus }).expiryStatus).toBe(
        ExpiryStatus.EXPIRING30,
      );
    });

    it('cost_info con contratti e decisioni; il tipo in sospeso segue lo stato, non gli eventi', async () => {
      qb.getOne.mockResolvedValue({
        id: 1,
        cost_status: 'TO_DECIDE',
        pending_since: '2020-01-01',
        assets: [
          {
            utilizerGrants: [
              {
                id: 7,
                deleted: false,
                status: 'ACTIVE',
                direction: 'ACTIVE',
                subject: 'Locazione',
              },
            ],
          },
        ],
      });
      const decisionRepo = {
        find: jest.fn().mockResolvedValue([{ utilizer_grant_id_fk: 7, decision: 'FOLLOWS' }]),
      };
      const eventRepo = {
        find: jest.fn().mockResolvedValue([
          {
            id: 1,
            type: 'TRANSFER',
            third_party_id_fk: 3,
            requested_on: '2020-01-01',
            effective_on: null,
            date_unknown: false,
            cancelled_on: null,
            deleted: false,
            utilizer_grant_id_fk: 7,
            create_date: new Date('2020-01-01T00:00:00Z'),
          },
        ]),
      };
      repo.manager.getRepository.mockImplementation((entity: { name: string }) =>
        entity.name === 'GrantUtilityDecision'
          ? decisionRepo
          : entity.name === 'UtilitySupplyEvent'
            ? eventRepo
            : contractRepo,
      );

      const result = (await service.findOne(1)) as unknown as {
        cost_info: { grants: unknown[]; pending: { type: string } };
      };

      expect(result.cost_info.grants).toEqual([
        { grant_id: 7, name: 'Locazione', decision: 'FOLLOWS' },
      ]);
      expect(result.cost_info.pending.type).toBe('DECISION');
    });

    it('supply_pending: attivazione richiesta e non avvenuta', async () => {
      qb.getOne.mockResolvedValue({ id: 1, cost_status: 'COMUNE', assets: [] });
      const eventRepo = {
        find: jest.fn().mockResolvedValue([
          {
            utility_id_fk: 1,
            type: 'ACTIVATION',
            requested_on: '2026-10-07',
            create_date: new Date('2026-10-08T08:00:00Z'),
          },
        ]),
      };
      repo.manager.getRepository.mockImplementation((entity: { name: string }) =>
        entity.name === 'UtilitySupplyEvent' ? eventRepo : contractRepo,
      );

      const result = (await service.findOne(1)) as unknown as {
        supply_pending: { type: string; since: string };
      };

      expect(result.supply_pending).toMatchObject({ type: 'ACTIVATION', since: '2026-10-07' });
    });

    it('restituisce null se non trovata (e non interroga il contratto corrente)', async () => {
      qb.getOne.mockResolvedValue(null);

      const result = await service.findOne(999);

      expect(result).toBeNull();
      expect(repo.manager.query).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it("crea l'utenza", async () => {
      const result = await service.create({ supply_expiry_date: null, asset_ids: [1] } as never, 4);

      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ created_by_user_id: 4, updated_by_user_id: 4 }),
      );
      expect(result).toBeDefined();
    });

    it('restituisce l’utenza riletta dopo la riconciliazione della riga iniziale', async () => {
      repo.save.mockImplementation(async (d: object) => ({ id: 81, ...d, supply_active: false }));
      const reloaded = {
        id: 81,
        supply_active: true,
        cost_status: 'COMUNE',
        assets: [],
        plants: [],
      };
      repo.findOne.mockResolvedValue(reloaded);

      const result = await service.create(
        { asset_ids: [1], initial_supply: { active: true } } as never,
        4,
      );

      expect(supplyEvents.createInitial.mock.invocationCallOrder[0]).toBeLessThan(
        repo.findOne.mock.invocationCallOrder[repo.findOne.mock.invocationCallOrder.length - 1],
      );
      expect(repo.findOne).toHaveBeenLastCalledWith({
        where: { id: 81 },
        relations: { assets: true, plants: true },
      });
      expect(result).toBe(reloaded);
    });

    it('se la rilettura fallisce restituisce comunque l’utenza salvata e logga l’id', async () => {
      const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      repo.save.mockImplementation(async (d: object) => ({ id: 82, ...d }));
      repo.findOne.mockRejectedValue(new Error('findOne ko'));

      try {
        const result = await service.create({ asset_ids: [1] } as never, 4);

        expect((result as unknown as { id: number }).id).toBe(82);
        expect(logged).toHaveBeenCalledTimes(1);
        expect(String(logged.mock.calls[0][0])).toContain('82');
      } finally {
        logged.mockRestore();
      }
    });

    it('rilancia un errore gestito se il salvataggio fallisce', async () => {
      repo.save.mockRejectedValue({ code: 'ALTRO' });

      await expect(service.create({ asset_ids: [1] } as never)).rejects.toThrow(HttpException);
    });

    it('senza initial_supply crea la riga iniziale «attiva, data non nota»', async () => {
      repo.save.mockImplementation(async (d: object) => ({ id: 77, ...d }));
      await service.create({ asset_ids: [1] } as never, 4);
      expect(supplyEvents.createInitial).toHaveBeenCalledWith(77, { active: true }, 4);
    });

    it('con initial_supply passa il valore indicato', async () => {
      repo.save.mockImplementation(async (d: object) => ({ id: 78, ...d }));
      const initial = { active: false, requested_on: '2026-10-01' };
      await service.create({ asset_ids: [1], initial_supply: initial } as never, 4);
      expect(supplyEvents.createInitial).toHaveBeenCalledWith(78, initial, 4);
    });

    it('initial_supply e i campi dello storico non finiscono sull’entity', async () => {
      await service.create({ asset_ids: [1], initial_supply: { active: true } } as never, 4);
      expect(repo.create.mock.calls[0][0]).not.toHaveProperty('initial_supply');
    });

    it('se la riga iniziale fallisce toglie l’utenza appena creata e rilancia', async () => {
      repo.save.mockImplementation(async (d: object) => ({ id: 79, ...d }));
      supplyEvents.createInitial.mockRejectedValue(new Error('boom'));
      await expect(service.create({ asset_ids: [1] } as never, 4)).rejects.toThrow();
      expect(repo.delete).toHaveBeenCalledWith(79);
    });

    it('se riga iniziale e compensazione falliscono, logga l’id e rilancia l’errore originale', async () => {
      const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      repo.save.mockImplementation(async (d: object) => ({ id: 80, ...d }));
      const original = new Error('createInitial ko');
      supplyEvents.createInitial.mockRejectedValue(original);
      repo.delete.mockRejectedValue(new Error('delete ko'));
      try {
        await expect(service.create({ asset_ids: [1] } as never, 4)).rejects.toBe(original);
        expect(logged).toHaveBeenCalledTimes(1);
        expect(String(logged.mock.calls[0][0])).toContain('80');
      } finally {
        logged.mockRestore();
      }
    });

    it('registra un evento CREATE in audit log', async () => {
      const auditLogService = { record: jest.fn() };
      (service as any).auditLogService = auditLogService;

      const result = await service.create({ supply_expiry_date: null, asset_ids: [1] } as never, 4);

      expect(auditLogService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          entityName: 'utilities',
          entityId: (result as unknown as { id: number }).id,
          action: 'CREATE',
          userId: 4,
        }),
      );
    });
  });

  describe('remove', () => {
    it("marca l'utenza come cancellata usando repo.findOne diretto (non il join sul contratto corrente)", async () => {
      const entity = { id: 1, deleted: false } as Utility;
      repo.findOne.mockResolvedValue(entity);

      await service.remove(1, 8);

      expect(repo.findOne).toHaveBeenCalledWith({ where: { id: 1 } });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1, deleted: true, updated_by_user_id: 8 }),
      );
    });

    it("lancia BadRequestException se l'utenza non esiste", async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.remove(999, 1)).rejects.toThrow(BadRequestException);
    });

    it('registra un evento DELETE in audit log', async () => {
      const entity = { id: 1, deleted: false } as Utility;
      repo.findOne.mockResolvedValue(entity);
      const auditLogService = { record: jest.fn() };
      (service as any).auditLogService = auditLogService;

      await service.remove(1, 8);

      expect(auditLogService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          entityName: 'utilities',
          entityId: 1,
          action: 'DELETE',
          userId: 8,
        }),
      );
    });
  });
  describe('impianti a servizio', () => {
    it('crea un’utenza collegata solo a un impianto', async () => {
      await service.create({ utility_id: 'U1', asset_ids: [], plant_ids: [7] } as never, 1);
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ assets: [], plants: [{ id: 7 }] }),
      );
    });

    it('rifiuta un’utenza senza immobili né impianti', async () => {
      await expect(
        service.create({ utility_id: 'U1', asset_ids: [], plant_ids: [] } as never, 1),
      ).rejects.toThrow(/immobile o un impianto/);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('rifiuta un impianto inesistente', async () => {
      plantRepo.count.mockResolvedValue(0);
      await expect(
        service.create({ utility_id: 'U1', asset_ids: [1], plant_ids: [99] } as never, 1),
      ).rejects.toThrow(/impianti/);
    });

    it('PATCH senza asset_ids/plant_ids non tocca i collegamenti', async () => {
      repo.findOne.mockResolvedValue({ id: 5, utility_id: 'U1', deleted: false });
      await service.update(5, { notes: 'x' } as never, 1);
      expect(plantRepo.count).not.toHaveBeenCalled();
      expect(repo.findOne).not.toHaveBeenCalledWith(
        expect.objectContaining({ relations: expect.objectContaining({ plants: true }) }),
      );
    });

    it('update che toglie l’ultimo immobile senza impianti viene rifiutato', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        utility_id: 'U1',
        deleted: false,
        assets: [{ id: 1 }],
        plants: [],
      });
      await expect(service.update(5, { asset_ids: [] } as never, 1)).rejects.toThrow(
        /immobile o un impianto/,
      );
    });

    it('update che sostituisce l’immobile con un impianto', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        utility_id: 'U1',
        deleted: false,
        assets: [{ id: 1 }],
        plants: [],
      });
      await service.update(5, { asset_ids: [], plant_ids: [7] } as never, 1);
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 5, plants: [{ id: 7 }] }),
      );
    });

    it('findOne e findAll caricano gli impianti collegati', async () => {
      await service.findOne(1);
      await service.findAll({} as never);
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith(
        'Utility.plants',
        'plants',
        'plants.deleted = false',
      );
    });
  });

  describe('immobili associati', () => {
    it('findAll con asset_id filtra via sotto-query su utility_assets, fuori da applyFilters', async () => {
      await service.findAll({ asset_id: 7 } as never);
      expect(qb.andWhere).toHaveBeenCalledWith(
        'Utility.id IN (SELECT ua.utility_id FROM utility_assets ua WHERE ua.asset_id = :filter_asset_id)',
        { filter_asset_id: 7 },
      );
      expect(qb.andWhere).not.toHaveBeenCalledWith(
        'Utility.asset_id = :filter_asset_id',
        expect.anything(),
      );
    });

    it('findOne carica immobili collegati con contratti immobiliari e parti', async () => {
      await service.findOne(1);
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith(
        'Utility.assets',
        'assets',
        'assets.deleted = false',
      );
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith(
        'utilizerGrants.parties',
        'grantParties',
        'grantParties.deleted = false',
      );
    });

    it('create salva gli immobili come relazione deduplicata', async () => {
      assetRepo.count.mockResolvedValue(2);
      await service.create({ utility_id: 'U1', asset_ids: [3, 4, 3] } as never, 1);
      expect(assetRepo.count).toHaveBeenCalledWith({
        where: { id: expect.anything(), deleted: false },
      });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ assets: [{ id: 3 }, { id: 4 }] }),
      );
    });

    it('create rifiuta se un immobile non esiste o è cancellato', async () => {
      assetRepo.count.mockResolvedValue(1);
      await expect(
        service.create({ utility_id: 'U1', asset_ids: [3, 99] } as never, 1),
      ).rejects.toThrow('Uno o più immobili associati non esistono o sono stati eliminati.');
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('update con asset_ids sostituisce gli immobili collegati', async () => {
      assetRepo.count.mockResolvedValue(1);
      repo.findOne.mockResolvedValue({ id: 10, utility_id: 'U1', deleted: false });

      await service.update(10, { asset_ids: [5] } as never, 1);

      expect(repo.save).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 10, assets: [{ id: 5 }] }),
      );
    });

    it('update che cambia gli immobili collegati registra la modifica in audit log', async () => {
      const auditLogService = { record: jest.fn() };
      (service as any).auditLogService = auditLogService;
      assetRepo.count.mockResolvedValue(1);
      assetRepo.find.mockResolvedValue([{ id: 5, asset_name: 'Scuola B' }]);
      repo.findOne.mockResolvedValue({
        id: 10,
        utility_id: 'U1',
        deleted: false,
        assets: [{ id: 3, asset_name: 'Scuola A' }],
      });

      await service.update(10, { asset_ids: [5] } as never, 1);

      expect(auditLogService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          entityName: 'utilities',
          entityId: 10,
          action: 'UPDATE',
          userId: 1,
          fields: [
            {
              fieldName: 'asset_ids',
              oldValue: '3',
              newValue: '5',
              oldLabel: 'Scuola A',
              newLabel: 'Scuola B',
            },
          ],
        }),
      );
    });

    it('update con gli stessi immobili (ordine diverso) non registra audit sugli immobili', async () => {
      const auditLogService = { record: jest.fn() };
      (service as any).auditLogService = auditLogService;
      assetRepo.count.mockResolvedValue(2);
      repo.findOne.mockResolvedValue({
        id: 10,
        utility_id: 'U1',
        deleted: false,
        assets: [{ id: 3 }, { id: 4 }],
      });

      await service.update(10, { asset_ids: [4, 3] } as never, 1);

      expect(auditLogService.record).not.toHaveBeenCalledWith(
        expect.objectContaining({
          fields: expect.arrayContaining([expect.objectContaining({ fieldName: 'asset_ids' })]),
        }),
      );
    });

    it('update con immobili cambiati riconcilia l’utenza', async () => {
      assetRepo.count.mockResolvedValue(1);
      repo.findOne.mockResolvedValue({
        id: 10,
        utility_id: 'U1',
        deleted: false,
        assets: [{ id: 3 }],
      });
      await service.update(10, { asset_ids: [5] } as never, 1);
      expect(supplyReconcile.reconcileManySafe).toHaveBeenCalledWith([10], 1);
    });

    it('update con gli stessi immobili (ordine diverso) o senza asset_ids non riconcilia', async () => {
      assetRepo.count.mockResolvedValue(2);
      repo.findOne.mockResolvedValue({
        id: 10,
        utility_id: 'U1',
        deleted: false,
        assets: [{ id: 3 }, { id: 4 }],
      });
      await service.update(10, { asset_ids: [4, 3] } as never, 1);
      repo.findOne.mockResolvedValue({ id: 10, utility_id: 'U1', deleted: false });
      await service.update(10, { notes: 'x' } as never, 1);
      expect(supplyReconcile.reconcileManySafe).not.toHaveBeenCalled();
    });

    it('cambio di capitolo: le righe automatiche dell’utenza si riassegnano', async () => {
      repo.findOne.mockResolvedValue({
        id: 10,
        utility_id: 'U1',
        deleted: false,
        budget_chapter_code_fk: 7,
      });
      await service.update(10, { budget_chapter_code_fk: 8 } as never, 1);
      expect(commitments.reconcileUtilities).toHaveBeenCalledWith([10]);
    });

    it('capitolo ricavato dalla destinazione: valore inviato diverso ignorato (scheda aperta da prima del ricalcolo)', async () => {
      repo.findOne.mockResolvedValue({
        id: 10,
        utility_id: 'U1',
        deleted: false,
        budget_chapter_code_fk: 7,
        chapter_source: 'DERIVED',
      });
      await expect(
        service.update(10, { budget_chapter_code_fk: 7 } as never, 1),
      ).resolves.toBeDefined();
      await expect(
        service.update(10, { budget_chapter_code_fk: 8 } as never, 1),
      ).resolves.toBeDefined();
      expect(commitments.reconcileUtilities).not.toHaveBeenCalled();
    });

    it('capitolo a mano: cambio ammesso', async () => {
      repo.findOne.mockResolvedValue({
        id: 10,
        utility_id: 'U1',
        deleted: false,
        budget_chapter_code_fk: 7,
        chapter_source: 'MANUAL',
      });
      await expect(
        service.update(10, { budget_chapter_code_fk: 8 } as never, 1),
      ).resolves.toBeDefined();
    });

    it('stesso capitolo o capitolo non inviato: nessun ricalcolo degli impegni', async () => {
      repo.findOne.mockResolvedValue({
        id: 10,
        utility_id: 'U1',
        deleted: false,
        budget_chapter_code_fk: 7,
      });
      await service.update(10, { budget_chapter_code_fk: 7 } as never, 1);
      await service.update(10, { notes: 'x' } as never, 1);
      expect(commitments.reconcileUtilities).not.toHaveBeenCalled();
    });

    it('i campi dello storico nel payload non vengono scritti', async () => {
      repo.findOne.mockResolvedValue({ id: 10, utility_id: 'U1', deleted: false });
      const spy = jest
        .spyOn(BaseService.prototype, 'update')
        .mockResolvedValue({ id: 10 } as never);
      await service.update(
        10,
        {
          notes: 'x',
          supply_active: false,
          activated_on: '2026-01-01',
          ceased_on: '2026-01-02',
          transferred_to_third_party_id: 3,
          transferred_on: '2026-01-03',
        } as never,
        1,
      );
      expect(spy).toHaveBeenCalledTimes(1);
      expect(Object.keys(spy.mock.calls[0][1] as object).sort()).toEqual(['notes']);
      spy.mockRestore();
    });

    describe('colonne di stato mai riscritte dal save (lost update)', () => {
      const STATE = [
        'supply_active',
        'activated_on',
        'ceased_on',
        'transferred_to_third_party_id',
        'transferred_on',
        'cost_status',
        'pending_since',
      ];
      // Entity come letta dal DB, nuova a ogni findOne.
      const stored = () => ({
        id: 10,
        utility_id: 'U1',
        deleted: false,
        supply_active: true,
        activated_on: '2020-01-01',
        ceased_on: null,
        transferred_to_third_party_id: 5,
        transferred_on: '2024-01-01',
        cost_status: 'TO_RECOVER',
        pending_since: '2026-01-01',
        assets: [{ id: 3 }],
        plants: [],
      });

      it('update con immobili cambiati: né il salvataggio del form né quello dei collegamenti le contengono', async () => {
        repo.findOne.mockImplementation(async () => stored());
        await service.update(
          10,
          { notes: 'x', asset_ids: [4], cost_status: 'COMUNE', pending_since: null } as never,
          1,
        );
        expect(repo.save).toHaveBeenCalledTimes(2);
        for (const [saved] of repo.save.mock.calls) {
          for (const k of STATE) expect(saved).not.toHaveProperty(k);
        }
        expect(repo.save.mock.calls[0][0]).toMatchObject({ notes: 'x' });
      });

      it('remove: il salvataggio della cancellazione non le contiene', async () => {
        repo.findOne.mockImplementation(async () => stored());
        await service.remove(10, 1);
        const [saved] = repo.save.mock.calls[0];
        expect(saved).toMatchObject({ deleted: true, updated_by_user_id: 1 });
        for (const k of STATE) expect(saved).not.toHaveProperty(k);
      });
    });

    it('create: i campi dello storico non arrivano all’entity', async () => {
      await service.create(
        {
          asset_ids: [1],
          supply_active: false,
          ceased_on: '2026-01-02',
          transferred_on: '2026-01-03',
        } as never,
        4,
      );
      const keys = Object.keys(repo.create.mock.calls[0][0]);
      for (const k of [
        'supply_active',
        'activated_on',
        'ceased_on',
        'transferred_to_third_party_id',
        'transferred_on',
      ]) {
        expect(keys).not.toContain(k);
      }
    });

    it('update senza asset_ids non tocca gli immobili collegati', async () => {
      repo.findOne.mockResolvedValue({ id: 10, utility_id: 'U1', deleted: false });

      await service.update(10, { notes: 'x' } as never, 1);

      expect(assetRepo.count).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalledWith(
        expect.objectContaining({ assets: expect.anything() }),
      );
    });
  });

  describe('stima consumo e matricola', () => {
    const persisted = {
      id: 5,
      utility_id: 'IT005',
      meter_number: 'M5',
      estimated_annual_consumption: '1200.00',
      estimated_consumption_source: 'HISTORY',
      estimated_consumption_set_at: null,
      updated_by_user_id: 1,
    };

    beforeEach(() => {
      repo.findOne.mockResolvedValue({ ...persisted });
    });

    it('stima modificata > 0: diventa MANUAL con data', async () => {
      await service.update(5, { estimated_annual_consumption: 1500 } as never, 2);
      const saved = repo.save.mock.calls[0][0];
      expect(saved.estimated_consumption_source).toBe('MANUAL');
      expect(saved.estimated_consumption_set_at).toBeInstanceOf(Date);
      expect(recalc.recalcUtility).not.toHaveBeenCalled();
    });

    it('stima invariata (stringa decimal vs number): origine non toccata', async () => {
      await service.update(5, { estimated_annual_consumption: 1200, notes: 'x' } as never, 2);
      const saved = repo.save.mock.calls[0][0];
      expect(saved.estimated_consumption_source).toBe('HISTORY');
      expect(recalc.recalcUtility).not.toHaveBeenCalled();
    });

    it('stima azzerata: NONE e ricalcolo da storico', async () => {
      await service.update(5, { estimated_annual_consumption: 0 } as never, 2);
      const saved = repo.save.mock.calls[0][0];
      expect(saved.estimated_consumption_source).toBe('NONE');
      expect(saved.estimated_consumption_set_at).toBeNull();
      expect(recalc.recalcUtility).toHaveBeenCalledWith(5);
    });

    it("codice cambiato già usato da un'altra utenza: 400 con id", async () => {
      qb.getOne.mockResolvedValueOnce({ id: 9, utility_id: 'IT009' });
      await expect(service.update(5, { utility_id: ' it009 ' } as never, 2)).rejects.toThrow(
        /IT009|it009.*id 9/,
      );
      expect(qb.where).toHaveBeenCalledWith(
        'u.deleted = false AND UPPER(TRIM(u.utility_id)) = UPPER(:code)',
        { code: 'it009' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith('u.id <> :utilityId', { utilityId: 5 });
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('codice cambiato libero: salvato senza spazi', async () => {
      await service.update(5, { utility_id: ' IT006 ' } as never, 2);
      expect(repo.save.mock.calls[0][0].utility_id).toBe('IT006');
    });

    it('codice invariato (maiuscole/spazi): nessun controllo', async () => {
      await service.update(5, { utility_id: 'it005' } as never, 2);
      expect(qb.where).not.toHaveBeenCalledWith(
        'u.deleted = false AND UPPER(TRIM(u.utility_id)) = UPPER(:code)',
        expect.anything(),
      );
    });

    it('codice vuoto in modifica: 400', async () => {
      await expect(service.update(5, { utility_id: '  ' } as never, 2)).rejects.toThrow(
        /obbligatorio/,
      );
    });

    it('matricola cambiata già usata da altra utenza: 400 con codice utenza', async () => {
      qb.getMany.mockResolvedValueOnce([{ id: 9, utility_id: 'IT009', meter_number: 'DUP' }]);
      await expect(service.update(5, { meter_number: 'DUP' } as never, 2)).rejects.toThrow(/IT009/);
    });

    it('matricola invariata (spazi/maiuscole): nessun check (duplicati storici non bloccano)', async () => {
      await service.update(5, { meter_number: ' m5 ', notes: 'y' } as never, 2);
      expect(qb.andWhere).not.toHaveBeenCalledWith(
        'LOWER(u.meter_number) LIKE :meter',
        expect.anything(),
      );
    });

    it('matricola salvata già trimmata (tab/spazi da import)', async () => {
      await service.update(5, { meter_number: ' M6	' } as never, 2);
      expect(repo.save.mock.calls[0][0].meter_number).toBe('M6');
      assetRepo.count.mockResolvedValue(1);
      await service.create({ utility_id: 'N2', asset_ids: [1], meter_number: ' M7 ' } as never, 2);
      expect(repo.create.mock.calls[0][0].meter_number).toBe('M7');
    });

    it('create con stima > 0: MANUAL', async () => {
      assetRepo.count.mockResolvedValue(1);
      await service.create(
        { utility_id: 'N1', asset_ids: [1], estimated_annual_consumption: 300 } as never,
        2,
      );
      const created = repo.create.mock.calls[0][0];
      expect(created.estimated_consumption_source).toBe('MANUAL');
      expect(created.estimated_consumption_set_at).toBeInstanceOf(Date);
    });
  });

  describe('tipologia ARERA', () => {
    // hard_type del tipo utenza letto dal repository dei tipi.
    const typeIs = (hardType: string | null) =>
      typeRepo.findOne.mockResolvedValue(hardType ? { hard_type: hardType } : null);

    it('create accetta una tipologia del tipo giusto', async () => {
      typeIs('WATER');
      await service.create(
        {
          utility_id: 'U1',
          utility_type_id_fk: 33,
          arera_category: 'WATER_OTHER',
          asset_ids: [1],
        } as never,
        1,
      );
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ arera_category: 'WATER_OTHER' }),
      );
    });

    it('create rifiuta con 400 una tipologia di un altro tipo', async () => {
      typeIs('GAS');
      await expect(
        service.create(
          {
            utility_id: 'U1',
            utility_type_id_fk: 34,
            arera_category: 'WATER_OTHER',
            asset_ids: [1],
          } as never,
          1,
        ),
      ).rejects.toThrow('Tipologia ARERA non valida per il tipo di utenza.');
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('create senza tipologia (o Internet con null) non interroga il tipo', async () => {
      await service.create(
        { utility_id: 'U1', utility_type_id_fk: 36, arera_category: null, asset_ids: [1] } as never,
        1,
      );
      expect(repo.manager.query).not.toHaveBeenCalledWith(
        expect.stringContaining('FROM utility_types'),
        expect.anything(),
      );
    });

    it('update che cambia solo il tipo e lascia una tipologia non più ammessa viene rifiutato', async () => {
      typeIs('GAS');
      repo.findOne.mockResolvedValue({
        id: 5,
        utility_type_id_fk: 33,
        arera_category: 'WATER_OTHER',
        deleted: false,
      });
      await expect(service.update(5, { utility_type_id_fk: 34 } as never, 1)).rejects.toThrow(
        'Tipologia ARERA non valida per il tipo di utenza.',
      );
    });

    it('update che cambia tipo e svuota la tipologia passa', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        utility_type_id_fk: 33,
        arera_category: 'WATER_OTHER',
        deleted: false,
      });
      await expect(
        service.update(5, { utility_type_id_fk: 34, arera_category: null } as never, 1),
      ).resolves.not.toThrow();
    });

    it('update senza tipo né tipologia non valida nulla', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        utility_type_id_fk: 33,
        arera_category: null,
        deleted: false,
      });
      await service.update(5, { notes: 'x' } as never, 1);
      expect(repo.manager.query).not.toHaveBeenCalledWith(
        expect.stringContaining('FROM utility_types'),
        expect.anything(),
      );
    });

    it('filtra per tipologia, per "non assegnata" e per disalimentabilità, fuori dal filtro generico', async () => {
      await service.findAll({ arera_category: 'GAS_OTHER', disconnectable: 'false' } as never);
      expect(qb.andWhere).toHaveBeenCalledWith('Utility.arera_category = :arera_category', {
        arera_category: 'GAS_OTHER',
      });
      expect(qb.andWhere).toHaveBeenCalledWith('Utility.disconnectable = :disconnectable', {
        disconnectable: 0,
      });

      qb.andWhere.mockClear();
      await service.findAll({ arera_category: 'NONE', disconnectable: 'unknown' } as never);
      expect(qb.andWhere).toHaveBeenCalledWith('Utility.arera_category IS NULL');
      expect(qb.andWhere).toHaveBeenCalledWith('Utility.disconnectable IS NULL');
      // Nessun LIKE generico sui due campi.
      expect(
        qb.andWhere.mock.calls.some((c) =>
          /arera_category LIKE|disconnectable LIKE/.test(String(c[0])),
        ),
      ).toBe(false);
    });

    it('findAll non fa più join sulle finalità', async () => {
      await service.findAll({} as never);
      expect(
        qb.leftJoinAndSelect.mock.calls.some((c) => String(c[0]).includes('utilityTypePurposes')),
      ).toBe(false);
    });
  });

  describe("categoria d'uso gas", () => {
    const typeIs = (hardType: string) =>
      typeRepo.findOne.mockResolvedValue({ hard_type: hardType });

    it("create accetta una categoria d'uso su un'utenza gas", async () => {
      typeIs('GAS');
      await service.create(
        {
          utility_id: 'U1',
          utility_type_id_fk: 34,
          gas_use_category: 'C3',
          asset_ids: [1],
        } as never,
        1,
      );
      expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ gas_use_category: 'C3' }));
    });

    it("create rifiuta con 400 una categoria d'uso su un'utenza non gas", async () => {
      typeIs('WATER');
      await expect(
        service.create(
          {
            utility_id: 'U1',
            utility_type_id_fk: 33,
            gas_use_category: 'C1',
            asset_ids: [1],
          } as never,
          1,
        ),
      ).rejects.toThrow("Categoria d'uso ammessa solo per le utenze gas.");
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('update che cambia tipo da gas ad acqua lasciando la categoria viene rifiutato', async () => {
      typeIs('WATER');
      repo.findOne.mockResolvedValue({
        id: 5,
        utility_type_id_fk: 34,
        gas_use_category: 'C2',
        deleted: false,
      });
      await expect(service.update(5, { utility_type_id_fk: 33 } as never, 1)).rejects.toThrow(
        "Categoria d'uso ammessa solo per le utenze gas.",
      );
    });

    it("filtra per categoria d'uso e per non assegnata", async () => {
      await service.findAll({ gas_use_category: 'T2' } as never);
      expect(qb.andWhere).toHaveBeenCalledWith('Utility.gas_use_category = :gas_use_category', {
        gas_use_category: 'T2',
      });
      qb.andWhere.mockClear();
      await service.findAll({ gas_use_category: 'NONE' } as never);
      expect(qb.andWhere).toHaveBeenCalledWith('Utility.gas_use_category IS NULL');
      expect(qb.andWhere.mock.calls.some((c) => /gas_use_category LIKE/.test(String(c[0])))).toBe(
        false,
      );
    });
  });

  describe('classe e tipo di lettura del contatore', () => {
    const typeIs = (hardType: string) =>
      typeRepo.findOne.mockResolvedValue({ hard_type: hardType });
    const create = (extra: Record<string, unknown>) =>
      service.create(
        { utility_id: 'U1', utility_type_id_fk: 34, asset_ids: [1], ...extra } as never,
        1,
      );

    it('gas: accetta classe e telelettura', async () => {
      typeIs('GAS');
      await create({ meter_class: 'G25', meter_reading_mode: 'REMOTE' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ meter_class: 'G25', meter_reading_mode: 'REMOTE' }),
      );
    });

    it('luce: tipo di lettura sì, classe no', async () => {
      typeIs('LIGHT');
      await create({ meter_reading_mode: 'MANUAL' });
      expect(repo.save).toHaveBeenCalled();
      await expect(create({ meter_class: 'G4' })).rejects.toThrow(
        'Classe del contatore ammessa solo per le utenze gas.',
      );
    });

    it('Internet: tipo di lettura rifiutato', async () => {
      typeIs('INTERNET');
      await expect(create({ meter_reading_mode: 'REMOTE' })).rejects.toThrow(
        'Tipo di lettura del contatore non ammesso per questo tipo di utenza.',
      );
    });

    it('update che cambia tipo da gas a luce lasciando la classe viene rifiutato', async () => {
      typeIs('LIGHT');
      repo.findOne.mockResolvedValue({
        id: 5,
        utility_type_id_fk: 34,
        meter_class: 'G6',
        deleted: false,
      });
      await expect(service.update(5, { utility_type_id_fk: 33 } as never, 1)).rejects.toThrow(
        'Classe del contatore ammessa solo per le utenze gas.',
      );
    });

    it('filtra per classe, tipo di lettura e non assegnato', async () => {
      await service.findAll({ meter_class: 'G4', meter_reading_mode: 'NONE' } as never);
      expect(qb.andWhere).toHaveBeenCalledWith('Utility.meter_class = :meter_class', {
        meter_class: 'G4',
      });
      expect(qb.andWhere).toHaveBeenCalledWith('Utility.meter_reading_mode IS NULL');
    });
  });
});
