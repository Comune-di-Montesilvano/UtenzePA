import { BadRequestException } from '@nestjs/common';
import * as queries from './consip-agreement.queries';
import { ConsipAgreementService, predominantType } from './consip-agreement.service';
import { ConsipAgreement } from './entity/consip-agreement.entity';

jest.mock('./consip-agreement.queries');
const typeCounts = jest.mocked(queries.utilityTypeCounts);
const agreementCounts = jest.mocked(queries.agreementTypeCounts);
const activeCounts = jest.mocked(queries.activeContractCounts);

describe('ConsipAgreementService', () => {
  beforeEach(() => {
    typeCounts.mockReset().mockResolvedValue([]);
    agreementCounts.mockReset().mockResolvedValue([]);
    activeCounts.mockReset().mockResolvedValue([]);
  });
  let service: ConsipAgreementService;
  let repo: {
    manager: object;
    createQueryBuilder: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let contractRepo: { find: jest.Mock; findOne: jest.Mock; save: jest.Mock };
  let commitments: { listRows: jest.Mock };
  let qb: {
    where: jest.Mock;
    andWhere: jest.Mock;
    leftJoinAndSelect: jest.Mock;
    orderBy: jest.Mock;
    getMany: jest.Mock;
  };

  beforeEach(() => {
    qb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    repo = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
      findOne: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn(async (data) => data),
      manager: {},
    };
    contractRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(async (d) => d),
    };
    commitments = { listRows: jest.fn().mockResolvedValue([]) };
    service = new ConsipAgreementService(
      repo as never,
      contractRepo as never,
      commitments as never,
    );
  });

  describe('contratti e impegni della convenzione', () => {
    const agreement = { id: 57, supplier_id: 46, deleted: false };

    it('collega un contratto dello stesso fornitore, con audit sul contratto', async () => {
      repo.findOne.mockResolvedValue(agreement);
      contractRepo.findOne.mockResolvedValue({
        id: 9,
        supplier_id_fk: 46,
        consip_agreement_id: null,
        deleted: false,
      });
      const record = jest.fn();
      (service as unknown as { auditLogService: unknown }).auditLogService = { record };
      await service.linkContract(57, 9, 3);
      expect(contractRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 9, consip_agreement_id: 57, updated_by_user_id: 3 }),
      );
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          entityName: 'contract',
          entityId: 9,
          fields: [
            expect.objectContaining({
              fieldName: 'consip_agreement_id',
              oldValue: null,
              newValue: 57,
            }),
          ],
        }),
      );
    });

    it('rifiuta un contratto di un altro fornitore', async () => {
      repo.findOne.mockResolvedValue(agreement);
      contractRepo.findOne.mockResolvedValue({
        id: 9,
        supplier_id_fk: 12,
        consip_agreement_id: null,
        deleted: false,
      });
      await expect(service.linkContract(57, 9, 3)).rejects.toThrow(BadRequestException);
      expect(contractRepo.save).not.toHaveBeenCalled();
    });

    it('non sposta in silenzio un contratto già su un’altra convenzione', async () => {
      repo.findOne.mockResolvedValue(agreement);
      contractRepo.findOne.mockResolvedValue({
        id: 9,
        supplier_id_fk: 46,
        consip_agreement_id: 58,
        deleted: false,
      });
      await expect(service.linkContract(57, 9, 3)).rejects.toThrow(
        'già collegato a un’altra convenzione',
      );
      expect(contractRepo.save).not.toHaveBeenCalled();
    });

    it('scollega solo un contratto di questa convenzione', async () => {
      repo.findOne.mockResolvedValue(agreement);
      contractRepo.findOne.mockResolvedValue({
        id: 9,
        supplier_id_fk: 46,
        consip_agreement_id: 58,
        deleted: false,
      });
      await expect(service.unlinkContract(57, 9, 3)).rejects.toThrow(BadRequestException);
      contractRepo.findOne.mockResolvedValue({
        id: 9,
        supplier_id_fk: 46,
        consip_agreement_id: 57,
        deleted: false,
      });
      await service.unlinkContract(57, 9, 3);
      expect(contractRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ consip_agreement_id: null }),
      );
    });

    it('impegni: quelli dei contratti della convenzione, totali sui soli importi noti', async () => {
      commitments.listRows.mockResolvedValue([
        { id: 1, amount: 100, spent: 30, remaining: 70 },
        { id: 2, amount: null, spent: 5, remaining: null },
      ]);
      const result = await service.commitments(57);
      expect(commitments.listRows).toHaveBeenCalledWith({ consip_agreement_id: 57 });
      expect(result.items.map((r) => r.id)).toEqual([1, 2]);
      expect(result.totals).toEqual({ amount: 100, spent: 35, remaining: 70 });
    });

    it('scheda: contratti collegati non cancellati', async () => {
      repo.findOne.mockResolvedValue(agreement);
      contractRepo.find.mockResolvedValue([
        {
          id: 9,
          cig_contract: 'A',
          consip_order: '1',
          supply_start_date: null,
          supply_expiry_date: null,
          closed: false,
        },
      ]);
      const result = await service.findOneWithContracts(57);
      expect(result.contracts.map((c) => c.id)).toEqual([9]);
      expect(contractRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { consip_agreement_id: 57, deleted: false } }),
      );
    });

    it('scheda: tipo di utenza prevalente degli ordini (collegamento al fabbisogno)', async () => {
      repo.findOne.mockResolvedValue(agreement);
      contractRepo.find.mockResolvedValue([{ id: 9 }, { id: 10 }]);
      typeCounts.mockResolvedValue([
        { hard_type: 'GAS', n: '2' },
        { hard_type: 'LIGHT', n: '5' },
      ]);
      const result = await service.findOneWithContracts(57);
      expect(typeCounts).toHaveBeenCalledWith(undefined, [9, 10]);
      expect(result.forecast_type).toBe('LIGHT');
    });

    it('scheda senza ordini: nessun tipo, nessuna query', async () => {
      repo.findOne.mockResolvedValue(agreement);
      contractRepo.find.mockResolvedValue([]);
      const result = await service.findOneWithContracts(57);
      expect(typeCounts).not.toHaveBeenCalled();
      expect(result.forecast_type).toBeNull();
    });

    it('scheda: stato dalle date e tipo indicato, altrimenti quello dei contratti', async () => {
      repo.findOne.mockResolvedValue({
        ...agreement,
        activation_date: '2099-01-01',
        expiration_date: '2099-12-31',
        supply_kind: null,
      });
      contractRepo.find.mockResolvedValue([{ id: 9 }]);
      typeCounts.mockResolvedValue([{ hard_type: 'GAS', n: '1' }]);
      const result = await service.findOneWithContracts(57);
      expect(result.status).toBe('UPCOMING');
      expect(result.kind).toBe('GAS');

      repo.findOne.mockResolvedValue({
        ...agreement,
        expiration_date: '2020-01-01',
        supply_kind: 'MOBILE',
      });
      contractRepo.find.mockResolvedValue([]);
      const other = await service.findOneWithContracts(57);
      expect(other.status).toBe('EXPIRED');
      expect(other.kind).toBe('MOBILE');
    });

    it('scheda: scaduta con contratti in corso (non chiusi, non bozze, non scaduti)', async () => {
      repo.findOne.mockResolvedValue({ ...agreement, expiration_date: '2020-01-01' });
      contractRepo.find.mockResolvedValue([
        { id: 1, closed: false, draft: false, supply_expiry_date: '2099-02-28' },
        { id: 2, closed: 0, draft: 0, supply_expiry_date: null },
        { id: 3, closed: true, draft: false, supply_expiry_date: '2099-01-01' },
        { id: 4, closed: false, draft: true, supply_expiry_date: '2099-01-01' },
        { id: 5, closed: false, draft: false, supply_expiry_date: '2020-06-30' },
      ]);
      const result = await service.findOneWithContracts(57);
      expect(result.status).toBe('EXPIRED_IN_USE');
      expect(result.active_contracts).toBe(2);
    });
  });

  describe('findAll', () => {
    it('filtra solo sulle colonne previste: chiavi sconosciute ignorate', async () => {
      await service.findAll({
        name: 'gas',
        supplier_id: 7,
        safeguard: true,
        'id = 1 OR 1': 'x',
        __proto__x: 1,
      } as never);
      expect(qb.andWhere.mock.calls).toEqual([
        ['consip_agreement.name LIKE :name', { name: '%gas%' }],
        ['consip_agreement.supplier_id = :supplier_id', { supplier_id: 7 }],
        ['consip_agreement.safeguard = :safeguard', { safeguard: true }],
      ]);
    });

    it('con deleted=true elenca gli eliminati, senza ripetere deleted tra i filtri generici', async () => {
      await service.findAll({ deleted: true } as never);
      expect(qb.where).toHaveBeenCalledWith('consip_agreement.deleted = :deleted', {
        deleted: true,
      });
      expect(qb.andWhere).not.toHaveBeenCalledWith(
        expect.stringContaining('.deleted'),
        expect.anything(),
      );
    });

    it('filtra le sole convenzioni non cancellate e fa il join col fornitore', async () => {
      await service.findAll();

      expect(qb.where).toHaveBeenCalledWith('consip_agreement.deleted = :deleted', {
        deleted: false,
      });
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('consip_agreement.supplier', 'supplier');
    });

    it('applica il filtro LIKE per name/description/cig_master', async () => {
      await service.findAll({ cig_master: 'CIG1' } as never);

      expect(qb.andWhere).toHaveBeenCalledWith('consip_agreement.cig_master LIKE :cig_master', {
        cig_master: '%CIG1%',
      });
    });

    it('applica il range sulla data di scadenza', async () => {
      await service.findAll({
        expiration_date_range: ['2026-01-01', '2026-12-31'],
      } as never);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'consip_agreement.expiration_date >= :expiration_date_start',
        {
          expiration_date_start: '2026-01-01',
        },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'consip_agreement.expiration_date <= :expiration_date_end',
        {
          expiration_date_end: '2026-12-31',
        },
      );
    });

    it('applica il filtro esatto per gli altri campi', async () => {
      await service.findAll({ supplier_id: 7 } as never);

      expect(qb.andWhere).toHaveBeenCalledWith('consip_agreement.supplier_id = :supplier_id', {
        supplier_id: 7,
      });
    });

    it('ordina per id ascendente e restituisce il risultato', async () => {
      const items = [{ id: 1 } as ConsipAgreement];
      qb.getMany.mockResolvedValue(items);

      const result = await service.findAll();

      expect(qb.orderBy).toHaveBeenCalledWith('consip_agreement.id', 'ASC');
      expect(result).toEqual([expect.objectContaining({ id: 1 })]);
    });

    it('aggiunge stato dalle date e tipo (indicato, altrimenti prevalente dei contratti)', async () => {
      qb.getMany.mockResolvedValue([
        { id: 1, supply_kind: null, activation_date: '2025-12-31', expiration_date: '2099-01-28' },
        { id: 2, supply_kind: 'MOBILE', activation_date: null, expiration_date: '2020-05-16' },
        { id: 3, supply_kind: null, activation_date: '2099-01-01', expiration_date: '2099-12-31' },
        { id: 4, supply_kind: 'LIGHT', activation_date: null, expiration_date: '2020-01-27' },
      ]);
      activeCounts.mockResolvedValue([{ agreement_id: 4, n: '3' }]);
      agreementCounts.mockResolvedValue([
        { agreement_id: 1, hard_type: 'GAS', n: 1 },
        { agreement_id: 1, hard_type: 'LIGHT', n: 5 },
      ]);
      const result = await service.findAll();
      expect(agreementCounts).toHaveBeenCalledWith(expect.anything(), [1, 2, 3, 4]);
      expect(activeCounts).toHaveBeenCalledWith(
        expect.anything(),
        [1, 2, 3, 4],
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      );
      expect(result.map((a) => [a.id, a.status, a.kind])).toEqual([
        [1, 'ACTIVE', 'LIGHT'],
        [2, 'EXPIRED', 'MOBILE'],
        [3, 'UPCOMING', null],
        [4, 'EXPIRED_IN_USE', 'LIGHT'],
      ]);
      expect(result.map((a) => a.active_contracts)).toEqual([0, 0, 0, 3]);
    });

    it('filtra per stato dopo il calcolo, senza metterlo nella query', async () => {
      qb.getMany.mockResolvedValue([
        { id: 1, supply_kind: 'LIGHT', activation_date: null, expiration_date: '2099-01-28' },
        { id: 2, supply_kind: 'LIGHT', activation_date: null, expiration_date: '2020-01-01' },
      ]);
      const result = await service.findAll({ status: 'EXPIRED' } as never);
      expect(result.map((a) => a.id)).toEqual([2]);
      expect(qb.andWhere).not.toHaveBeenCalledWith(
        expect.stringContaining('status'),
        expect.anything(),
      );
    });
  });

  describe('recommended', () => {
    it('per tipo la convenzione attiva e la prossima, dalle non cancellate', async () => {
      qb.getMany.mockResolvedValue([
        {
          id: 2,
          name: 'EE23',
          supply_kind: 'LIGHT',
          safeguard: 0,
          activation_date: '2025-12-31',
          expiration_date: '2099-01-28',
        },
        {
          id: 3,
          name: 'EE24',
          supply_kind: 'LIGHT',
          safeguard: 0,
          activation_date: '2099-01-29',
          expiration_date: '2099-12-31',
        },
        {
          id: 9,
          name: 'Salvaguardia',
          supply_kind: 'LIGHT',
          safeguard: 1,
          activation_date: null,
          expiration_date: '2099-12-31',
        },
      ]);
      const result = await service.recommended();
      expect(qb.where).toHaveBeenCalledWith('consip_agreement.deleted = :deleted', {
        deleted: false,
      });
      expect(result).toEqual([
        {
          kind: 'LIGHT',
          current: {
            id: 2,
            name: 'EE23',
            activation_date: '2025-12-31',
            expiration_date: '2099-01-28',
          },
          next: {
            id: 3,
            name: 'EE24',
            activation_date: '2099-01-29',
            expiration_date: '2099-12-31',
          },
        },
      ]);
    });
  });

  describe('date di attivazione e scadenza', () => {
    it('crea: attivazione dopo la scadenza = 400', async () => {
      await expect(
        service.create(
          { name: 'X', activation_date: '2027-02-01', expiration_date: '2027-01-01' } as never,
          1,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('modifica: attivazione nuova confrontata con la scadenza già salvata', async () => {
      repo.findOne.mockResolvedValue({
        id: 1,
        activation_date: null,
        expiration_date: '2027-01-28',
      });
      await expect(
        service.update(1, { activation_date: '2027-02-01' } as never, 3),
      ).rejects.toThrow('La data di attivazione non può essere successiva alla scadenza.');
    });
  });

  describe('create (ereditato da BaseService)', () => {
    it('crea la convenzione', async () => {
      const result = await service.create({ name: 'Convenzione 1' } as never, 1);

      expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Convenzione 1' }));
      expect(result).toEqual(expect.objectContaining({ name: 'Convenzione 1' }));
    });
  });

  describe('update (ereditato da BaseService)', () => {
    it('aggiorna la convenzione esistente', async () => {
      const entity = { id: 1, name: 'Convenzione 1' } as ConsipAgreement;
      repo.findOne.mockResolvedValue(entity);

      await service.update(1, { name: 'Convenzione 2' } as never, 3);

      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Convenzione 2', updated_by_user_id: 3 }),
      );
    });

    it('lancia BadRequestException se la convenzione non esiste', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.update(999, { name: 'X' } as never)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('remove (ereditato da BaseService)', () => {
    it('marca la convenzione come cancellata', async () => {
      const entity = { id: 1, deleted: false } as ConsipAgreement;
      repo.findOne.mockResolvedValue(entity);

      await service.remove(1, 4);

      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1, deleted: true, updated_by_user_id: 4 }),
      );
    });
  });
});

describe('predominantType', () => {
  it('il tipo con più utenze; a pari merito luce, gas, acqua, connettività; nessuna = null', () => {
    expect(
      predominantType([
        { hard_type: 'WATER', n: 3 },
        { hard_type: 'GAS', n: 3 },
      ]),
    ).toBe('GAS');
    expect(predominantType([{ hard_type: 'INTERNET', n: '1' }])).toBe('INTERNET');
    expect(predominantType([{ hard_type: null, n: 4 }])).toBeNull();
    expect(predominantType([])).toBeNull();
  });
});
