import { In, IsNull } from 'typeorm';
import { MapService } from './map.service';

describe('MapService', () => {
  let service: MapService;
  let assetRepo: { find: jest.Mock };
  let utilityRepo: { find: jest.Mock };
  let plantRepo: { find: jest.Mock };
  let complexRepo: { find: jest.Mock };

  beforeEach(() => {
    assetRepo = { find: jest.fn() };
    utilityRepo = { find: jest.fn() };
    plantRepo = { find: jest.fn().mockResolvedValue([]) };
    complexRepo = { find: jest.fn().mockResolvedValue([]) };
    service = new MapService(
      assetRepo as never,
      utilityRepo as never,
      plantRepo as never,
      complexRepo as never,
    );
  });

  describe('complessi', () => {
    const located = (id: number, lat: string, lng: string, over: Record<string, unknown> = {}) => ({
      id,
      asset_name: `imm_${id}`,
      address: null,
      latitude: lat,
      longitude: lng,
      geocoded_latitude: null,
      geocoded_longitude: null,
      deleted: false,
      nature_id: 1,
      function_id: 2,
      status: 'Attivo',
      complex_id: 5,
      ...over,
    });

    it('punto complesso al centro degli immobili localizzati, con i loro id', async () => {
      assetRepo.find.mockResolvedValue([]);
      utilityRepo.find.mockResolvedValue([]);
      complexRepo.find.mockResolvedValue([
        {
          id: 5,
          name: 'Palazzina',
          address: 'Via Salieri',
          latitude: null,
          longitude: null,
          complex_type: null,
          assets: [
            located(1, '42.0', '14.0'),
            located(2, '42.2', '14.2'),
            located(3, '42.4', '14.4', { deleted: true }),
          ],
        },
      ]);

      const { points } = await service.getPoints({});

      expect(points).toContainEqual(
        expect.objectContaining({
          id: 5,
          type: 'complex',
          lat: '42.100000',
          lng: '14.100000',
          assetIds: [1, 2],
          source: 'geocoded',
        }),
      );
    });

    it('pin nella posizione condivisa dalla maggioranza degli immobili, non nella media', async () => {
      assetRepo.find.mockResolvedValue([]);
      utilityRepo.find.mockResolvedValue([]);
      complexRepo.find.mockResolvedValue([
        {
          id: 5,
          name: 'Palazzina',
          address: null,
          latitude: null,
          longitude: null,
          complex_type: null,
          assets: [
            located(1, '42.5', '14.1'),
            located(2, '42.5', '14.1'),
            located(3, '42.3', '14.3'),
          ],
        },
      ]);

      const { points } = await service.getPoints({});

      expect(points).toContainEqual(
        expect.objectContaining({
          id: 5,
          type: 'complex',
          lat: '42.5',
          lng: '14.1',
          assetIds: [1, 2, 3],
        }),
      );
    });

    it('posizione propria e immobili senza coordinate: il complesso compare comunque', async () => {
      assetRepo.find.mockResolvedValue([]);
      utilityRepo.find.mockResolvedValue([]);
      complexRepo.find.mockResolvedValue([
        {
          id: 5,
          name: 'Plesso',
          address: null,
          latitude: '42.5',
          longitude: '14.5',
          complex_type: null,
          assets: [located(1, '', '')],
        },
      ]);

      const { points } = await service.getPoints({});

      expect(points).toContainEqual(
        expect.objectContaining({
          id: 5,
          type: 'complex',
          lat: '42.5',
          lng: '14.5',
          assetIds: [1],
        }),
      );
    });

    it('posizione propria del complesso: source gps', async () => {
      assetRepo.find.mockResolvedValue([]);
      utilityRepo.find.mockResolvedValue([]);
      complexRepo.find.mockResolvedValue([
        {
          id: 5,
          name: 'Plesso',
          address: null,
          latitude: '42.5',
          longitude: '14.5',
          complex_type: null,
          assets: [located(1, '42.0', '14.0')],
        },
      ]);

      const { points } = await service.getPoints({});

      expect(points).toContainEqual(
        expect.objectContaining({
          id: 5,
          type: 'complex',
          lat: '42.5',
          lng: '14.5',
          source: 'gps',
        }),
      );
    });

    it('nessun immobile visibile dopo i filtri: niente punto complesso', async () => {
      assetRepo.find.mockResolvedValue([]);
      utilityRepo.find.mockResolvedValue([]);
      complexRepo.find.mockResolvedValue([
        {
          id: 5,
          name: 'Plesso',
          latitude: '42.5',
          longitude: '14.5',
          complex_type: null,
          assets: [located(1, '42.0', '14.0', { function_id: 9 })],
        },
      ]);

      const { points } = await service.getPoints({ functionIds: [2] });

      expect(points.some((p) => p.type === 'complex')).toBe(false);
    });

    it('showComplexes=false: nessun punto complesso', async () => {
      assetRepo.find.mockResolvedValue([]);
      utilityRepo.find.mockResolvedValue([]);
      complexRepo.find.mockResolvedValue([
        {
          id: 5,
          name: 'Plesso',
          latitude: '42.5',
          longitude: '14.5',
          complex_type: null,
          assets: [located(1, '42.0', '14.0')],
        },
      ]);

      const { points } = await service.getPoints({ showComplexes: false });

      expect(points.some((p) => p.type === 'complex')).toBe(false);
    });

    it('raggruppamento amministrativo: nessun pin, gli immobili restano punti singoli', async () => {
      assetRepo.find.mockResolvedValue([located(1, '42.0', '14.0')]);
      utilityRepo.find.mockResolvedValue([]);
      complexRepo.find.mockResolvedValue([
        {
          id: 5,
          name: 'Istituto comprensivo',
          kind: 'ADMINISTRATIVE',
          latitude: null,
          longitude: null,
          complex_type: null,
          assets: [located(1, '42.0', '14.0')],
        },
      ]);

      const { points } = await service.getPoints({});

      expect(points.some((p) => p.type === 'complex')).toBe(false);
      expect(points).toContainEqual(expect.objectContaining({ id: 1, type: 'asset' }));
    });

    it('punto immobile con complexId', async () => {
      assetRepo.find.mockResolvedValue([located(1, '42.0', '14.0')]);
      utilityRepo.find.mockResolvedValue([]);

      const { points } = await service.getPoints({ showComplexes: false });

      expect(points[0]).toMatchObject({ id: 1, type: 'asset', complexId: 5 });
    });
  });

  describe('impianti', () => {
    const noCoords = {
      latitude: null,
      longitude: null,
      geocoded_latitude: null,
      geocoded_longitude: null,
    };

    it('aggiunge gli impianti con posizione e mette tra i non geolocalizzati quelli senza', async () => {
      plantRepo.find.mockResolvedValue([
        {
          id: 1,
          code: 'fon_1',
          name: 'Fontana',
          type: 'FOUNTAIN',
          address: null,
          ...noCoords,
          latitude: '42.5',
          longitude: '14.1',
          assets: [],
        },
        {
          id: 2,
          code: 'fon_2',
          name: 'Fontana 2',
          type: 'FOUNTAIN',
          address: 'via X',
          ...noCoords,
          assets: [],
        },
      ]);
      const { points, ungeolocated } = await service.getPoints({
        showAssets: false,
        showUtilities: false,
      });
      expect(points).toEqual([
        {
          id: 1,
          type: 'plant',
          name: 'Fontana',
          address: null,
          lat: '42.5',
          lng: '14.1',
          source: 'gps',
          plantType: 'FOUNTAIN',
        },
      ]);
      expect(ungeolocated).toEqual([
        { id: 2, type: 'plant', name: 'Fontana 2', reason: 'geocode_failed' },
      ]);
    });

    it('impianto dentro un immobile con GPS: posizione dell’immobile, non stimata', async () => {
      plantRepo.find.mockResolvedValue([
        {
          id: 3,
          code: 'T1',
          name: 'Centrale',
          type: 'THERMAL',
          address: null,
          ...noCoords,
          // geocodifica dell'impianto ignorata: vale l'immobile
          geocoded_latitude: '42.9',
          geocoded_longitude: '14.9',
          assets: [{ ...noCoords, latitude: '42.6', longitude: '14.2', address: 'via Y' }],
        },
      ]);
      const { points } = await service.getPoints({ showAssets: false, showUtilities: false });
      expect(points[0]).toEqual(
        expect.objectContaining({ id: 3, lat: '42.6', source: 'gps', address: 'via Y' }),
      );
    });

    it('impianto dentro un immobile solo geocodificato: stimata come l’immobile', async () => {
      plantRepo.find.mockResolvedValue([
        {
          id: 3,
          code: 'E1',
          name: 'Impianto elettrico',
          type: 'ELECTRICAL_SYSTEM',
          address: null,
          ...noCoords,
          assets: [{ ...noCoords, geocoded_latitude: '42.6', geocoded_longitude: '14.2' }],
        },
      ]);
      const { points } = await service.getPoints({ showAssets: false, showUtilities: false });
      expect(points[0]).toEqual(
        expect.objectContaining({ id: 3, lat: '42.6', source: 'geocoded' }),
      );
    });

    it('impianto collegato a un immobile: assetId dell’immobile localizzabile', async () => {
      plantRepo.find.mockResolvedValue([
        {
          id: 3,
          code: 'T1',
          name: 'Centrale',
          type: 'THERMAL',
          address: null,
          ...noCoords,
          latitude: '42.7',
          longitude: '14.3',
          assets: [{ id: 8, ...noCoords, latitude: '42.6', longitude: '14.2' }],
        },
      ]);
      const { points } = await service.getPoints({ showAssets: false, showUtilities: false });
      expect(points[0]).toEqual(expect.objectContaining({ id: 3, assetId: 8, lat: '42.7' }));
    });

    it('utenza con gps proprio collegata a un impianto: plantId per la linea', async () => {
      utilityRepo.find.mockResolvedValue([
        {
          id: 9,
          utility_id: 'IT001',
          latitude: '42.9',
          longitude: '14.9',
          assets: [],
          plants: [{ id: 5, deleted: false, ...noCoords, assets: [] }],
          utilityType: {},
        },
      ]);
      const { points } = await service.getPoints({ showAssets: false, showPlants: false });
      expect(points[0]).toEqual(
        expect.objectContaining({ id: 9, source: 'gps', assetId: null, plantId: 5 }),
      );
    });

    it('showPlants=false e filtro plantTypes', async () => {
      await service.getPoints({
        showAssets: false,
        showUtilities: false,
        plantTypes: ['FOUNTAIN'],
      } as never);
      expect(plantRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { deleted: false, type: In(['FOUNTAIN']) },
          relations: { assets: true },
        }),
      );
      plantRepo.find.mockClear();
      await service.getPoints({ showAssets: false, showUtilities: false, showPlants: false });
      expect(plantRepo.find).not.toHaveBeenCalled();
    });

    it('utenza collegata solo a un impianto: posizionata con le coordinate dell’impianto', async () => {
      utilityRepo.find.mockResolvedValue([
        {
          id: 9,
          utility_id: 'IT001',
          latitude: null,
          longitude: null,
          assets: [],
          plants: [
            {
              id: 1,
              address: 'via F',
              ...noCoords,
              latitude: '42.5',
              longitude: '14.1',
              assets: [],
            },
          ],
          utilityType: {},
        },
      ]);
      const { points, ungeolocated } = await service.getPoints({
        showAssets: false,
        showPlants: false,
      });
      expect(points).toEqual([
        expect.objectContaining({
          id: 9,
          type: 'utility',
          plantId: 1,
          assetId: null,
          lat: '42.5',
          lng: '14.1',
          address: 'via F',
        }),
      ]);
      expect(ungeolocated).toEqual([]);
    });

    it('utenza su immobile e impianto nello stesso punto: un solo marker', async () => {
      const asset = { id: 4, address: 'via Z', ...noCoords, latitude: '42.5', longitude: '14.1' };
      utilityRepo.find.mockResolvedValue([
        {
          id: 9,
          utility_id: 'IT001',
          latitude: null,
          longitude: null,
          assets: [asset],
          plants: [{ id: 1, address: null, ...noCoords, assets: [asset] }],
          utilityType: {},
        },
      ]);
      const { points } = await service.getPoints({ showAssets: false, showPlants: false });
      expect(points).toHaveLength(1);
      expect(points[0]).toEqual(expect.objectContaining({ assetId: 4 }));
    });

    it('utenza senza posizione né su immobili né su impianti: non geolocalizzata', async () => {
      utilityRepo.find.mockResolvedValue([
        {
          id: 9,
          utility_id: 'IT001',
          latitude: null,
          longitude: null,
          assets: [],
          plants: [{ id: 1, address: 'via F', ...noCoords, assets: [] }],
          utilityType: {},
        },
      ]);
      const { ungeolocated } = await service.getPoints({ showAssets: false, showPlants: false });
      expect(ungeolocated).toEqual([
        { id: 9, type: 'utility', name: 'IT001', reason: 'geocode_failed' },
      ]);
    });
  });

  it('un asset con gps reale produce un punto source=gps', async () => {
    assetRepo.find.mockResolvedValue([
      {
        id: 1,
        asset_name: 'Scuola A',
        address: 'Via Roma 1',
        latitude: '42.5',
        longitude: '14.1',
        geocoded_latitude: null,
        geocoded_longitude: null,
      },
    ]);
    utilityRepo.find.mockResolvedValue([]);

    const { points, ungeolocated } = await service.getPoints({});

    expect(points).toEqual([
      {
        id: 1,
        type: 'asset',
        name: 'Scuola A',
        address: 'Via Roma 1',
        lat: '42.5',
        lng: '14.1',
        source: 'gps',
        icon: null,
      },
    ]);
    expect(ungeolocated).toEqual([]);
  });

  it('un asset senza gps ma con geocoded produce un punto source=geocoded', async () => {
    assetRepo.find.mockResolvedValue([
      {
        id: 2,
        asset_name: 'Scuola B',
        address: 'Via Milano 2',
        latitude: null,
        longitude: null,
        geocoded_latitude: '42.6',
        geocoded_longitude: '14.2',
      },
    ]);
    utilityRepo.find.mockResolvedValue([]);

    const { points } = await service.getPoints({});

    expect(points[0].source).toBe('geocoded');
    expect(points[0].lat).toBe('42.6');
  });

  it('un asset senza indirizzo né gps finisce in ungeolocated con reason no_address', async () => {
    assetRepo.find.mockResolvedValue([
      {
        id: 3,
        asset_name: 'Scuola C',
        address: null,
        latitude: null,
        longitude: null,
        geocoded_latitude: null,
        geocoded_longitude: null,
      },
    ]);
    utilityRepo.find.mockResolvedValue([]);

    const { points, ungeolocated } = await service.getPoints({});

    expect(points).toEqual([]);
    expect(ungeolocated).toEqual([
      { id: 3, type: 'asset', name: 'Scuola C', reason: 'no_address' },
    ]);
  });

  it('un asset con indirizzo ma geocoding fallito finisce in ungeolocated con reason geocode_failed', async () => {
    assetRepo.find.mockResolvedValue([
      {
        id: 4,
        asset_name: 'Scuola D',
        address: 'Via Ignota 9',
        latitude: null,
        longitude: null,
        geocoded_latitude: null,
        geocoded_longitude: null,
      },
    ]);
    utilityRepo.find.mockResolvedValue([]);

    const { ungeolocated } = await service.getPoints({});

    expect(ungeolocated).toEqual([
      { id: 4, type: 'asset', name: 'Scuola D', reason: 'geocode_failed' },
    ]);
  });

  it('una utility con gps proprio produce un punto indipendente', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([
      {
        id: 10,
        utility_id: 'UT-1',
        latitude: '42.9',
        longitude: '14.9',
        assets: [
          {
            id: 1,
            asset_name: 'Scuola A',
            latitude: null,
            longitude: null,
            geocoded_latitude: null,
            geocoded_longitude: null,
          },
        ],
      },
    ]);

    const { points } = await service.getPoints({});

    expect(points).toEqual([
      {
        id: 10,
        type: 'utility',
        name: 'UT-1',
        address: null,
        lat: '42.9',
        lng: '14.9',
        source: 'gps',
        assetId: 1,
      },
    ]);
  });

  it("una utility senza gps eredita la posizione (reale) dell'asset collegato", async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([
      {
        id: 11,
        utility_id: 'UT-2',
        latitude: null,
        longitude: null,
        assets: [
          {
            id: 1,
            asset_name: 'Scuola A',
            address: 'Via Roma 1',
            latitude: '42.5',
            longitude: '14.1',
            geocoded_latitude: null,
            geocoded_longitude: null,
          },
        ],
      },
    ]);

    const { points } = await service.getPoints({});

    expect(points).toEqual([
      {
        id: 11,
        type: 'utility',
        name: 'UT-2',
        address: 'Via Roma 1',
        lat: '42.5',
        lng: '14.1',
        source: 'gps',
        assetId: 1,
      },
    ]);
  });

  it('una utility senza gps il cui asset non ha posizione finisce in ungeolocated ereditando la reason', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([
      {
        id: 12,
        utility_id: 'UT-3',
        latitude: null,
        longitude: null,
        assets: [
          {
            id: 1,
            asset_name: 'Scuola A',
            address: null,
            latitude: null,
            longitude: null,
            geocoded_latitude: null,
            geocoded_longitude: null,
          },
        ],
      },
    ]);

    const { points, ungeolocated } = await service.getPoints({});

    expect(points).toEqual([]);
    expect(ungeolocated).toEqual([{ id: 12, type: 'utility', name: 'UT-3', reason: 'no_address' }]);
  });

  it('utilityTypeIds non restringe più gli immobili (solo il livello utenze)', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([]);

    await service.getPoints({ utilityTypeIds: [5] });

    expect(assetRepo.find.mock.calls[0][0].where).not.toHaveProperty('id');
    expect(utilityRepo.find).toHaveBeenCalledTimes(1);
  });

  it('showAssets=false esclude gli asset dai risultati', async () => {
    assetRepo.find.mockResolvedValue([
      {
        id: 1,
        asset_name: 'Scuola A',
        address: 'Via Roma 1',
        latitude: '42.5',
        longitude: '14.1',
        geocoded_latitude: null,
        geocoded_longitude: null,
      },
    ]);
    utilityRepo.find.mockResolvedValue([]);

    const { points } = await service.getPoints({ showAssets: false });

    expect(assetRepo.find).not.toHaveBeenCalled();
    expect(points).toEqual([]);
  });
  it('icona immobile: solo dalla funzione', async () => {
    assetRepo.find.mockResolvedValue([
      {
        id: 5,
        asset_name: 'A',
        address: 'x',
        latitude: '42.5',
        longitude: '14.1',
        assetFunction: { icon: 'sports_soccer' },
      },
      {
        id: 6,
        asset_name: 'B',
        address: 'x',
        latitude: '42.6',
        longitude: '14.2',
        assetFunction: null,
      },
    ]);
    utilityRepo.find.mockResolvedValue([]);

    const { points } = await service.getPoints({});

    expect(points.map((p) => p.icon)).toEqual(['sports_soccer', null]);
    expect(assetRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({ relations: { assetFunction: true } }),
    );
  });

  it('tipologia e funzione fanno da perimetro: immobili, utenze e impianti collegati', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([]);

    await service.getPoints({ natureIds: [1], functionIds: [2] });

    const perimeter = { nature_id: In([1]), function_id: In([2]) };
    expect(assetRepo.find.mock.calls[0][0].where).toEqual(expect.objectContaining(perimeter));
    expect(plantRepo.find.mock.calls[0][0].where).toEqual(
      expect.objectContaining({ assets: perimeter }),
    );
    // Utenza nel perimetro se collegata a un immobile o a un impianto di un immobile del perimetro.
    expect(utilityRepo.find.mock.calls[0][0].where).toEqual([
      expect.objectContaining({ assets: perimeter }),
      expect.objectContaining({ plants: { assets: perimeter } }),
    ]);
  });

  it('lo stato filtra solo gli immobili, non il perimetro di utenze e impianti', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([]);

    await service.getPoints({ statuses: ['Attivo'] as never });

    expect(assetRepo.find.mock.calls[0][0].where).toEqual(
      expect.objectContaining({ status: In(['Attivo']) }),
    );
    expect(plantRepo.find.mock.calls[0][0].where).not.toHaveProperty('assets');
    expect(utilityRepo.find.mock.calls[0][0].where).not.toHaveProperty('assets');
  });

  it('utenze cessate escluse con includeInactiveUtilities=false, stati impianto filtrati', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([]);

    await service.getPoints({
      includeInactiveUtilities: false,
      plantStatuses: ['ACTIVE'] as never,
    });

    expect(utilityRepo.find.mock.calls[0][0].where).toEqual(
      expect.objectContaining({ supply_active: true, transferred_to_third_party_id: IsNull() }),
    );
    expect(plantRepo.find.mock.calls[0][0].where).toEqual(
      expect.objectContaining({ status: In(['ACTIVE']) }),
    );
  });

  it('segna inactive immobili dismessi, utenze cessate e impianti dismessi', async () => {
    assetRepo.find.mockResolvedValue([
      {
        id: 1,
        asset_name: 'A',
        address: 'x',
        latitude: '42.5',
        longitude: '14.1',
        status: 'Dismesso',
      },
      {
        id: 2,
        asset_name: 'B',
        address: 'x',
        latitude: '42.6',
        longitude: '14.2',
        status: 'Attivo',
      },
    ]);
    plantRepo.find.mockResolvedValue([
      {
        id: 3,
        name: 'P',
        type: 'FOUNTAIN',
        status: 'DECOMMISSIONED',
        latitude: '42.7',
        longitude: '14.3',
        assets: [],
      },
    ]);
    utilityRepo.find.mockResolvedValue([
      {
        id: 4,
        utility_id: 'U',
        latitude: '42.8',
        longitude: '14.4',
        supply_active: false,
        assets: [],
        plants: [],
      },
    ]);

    const { points } = await service.getPoints({});

    const flags = Object.fromEntries(points.map((p) => [`${p.type}${p.id}`, p.inactive ?? false]));
    expect(flags).toEqual({ asset1: true, asset2: false, plant3: true, utility4: true });
  });

  it('utenza volturata: flag transferred, non inactive (anche se il dato fisico è cessata)', async () => {
    assetRepo.find.mockResolvedValue([]);
    plantRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([
      {
        id: 5,
        utility_id: 'U5',
        latitude: '42.8',
        longitude: '14.4',
        supply_active: true,
        transferred_to_third_party_id: 3,
        assets: [],
        plants: [],
      },
      {
        id: 6,
        utility_id: 'U6',
        latitude: '42.9',
        longitude: '14.5',
        supply_active: false,
        transferred_to_third_party_id: 3,
        assets: [],
        plants: [],
      },
      {
        id: 7,
        utility_id: 'U7',
        latitude: '43.0',
        longitude: '14.6',
        supply_active: true,
        transferred_to_third_party_id: null,
        assets: [],
        plants: [],
      },
    ]);
    const { points } = await service.getPoints({});
    const pick = (id: number) => points.find((p) => p.type === 'utility' && p.id === id);
    expect(pick(5)).toMatchObject({ transferred: true });
    expect(pick(5)?.inactive).toBeUndefined();
    expect(pick(6)).toMatchObject({ transferred: true });
    expect(pick(6)?.inactive).toBeUndefined();
    expect(pick(7)?.transferred).toBeUndefined();
  });

  it('utenza senza gps collegata a due immobili produce un punto per ciascuno', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([
      {
        id: 20,
        utility_id: 'UT-20',
        latitude: null,
        longitude: null,
        assets: [
          { id: 1, address: 'Via A', latitude: '42.1', longitude: '14.1' },
          { id: 2, address: 'Via B', latitude: '42.2', longitude: '14.2' },
        ],
      },
    ]);

    const { points, ungeolocated } = await service.getPoints({});

    expect(points).toEqual([
      {
        id: 20,
        type: 'utility',
        name: 'UT-20',
        address: 'Via A',
        lat: '42.1',
        lng: '14.1',
        source: 'gps',
        assetId: 1,
      },
      {
        id: 20,
        type: 'utility',
        name: 'UT-20',
        address: 'Via B',
        lat: '42.2',
        lng: '14.2',
        source: 'gps',
        assetId: 2,
      },
    ]);
    expect(ungeolocated).toEqual([]);
  });

  it('utenza con gps proprio e due immobili produce un solo punto (assetId = primo)', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([
      {
        id: 21,
        utility_id: 'UT-21',
        latitude: '43.0',
        longitude: '15.0',
        assets: [
          { id: 1, address: 'Via A' },
          { id: 2, address: 'Via B' },
        ],
      },
    ]);

    const { points } = await service.getPoints({});

    expect(points).toEqual([
      {
        id: 21,
        type: 'utility',
        name: 'UT-21',
        address: 'Via A',
        lat: '43.0',
        lng: '15.0',
        source: 'gps',
        assetId: 1,
      },
    ]);
  });

  it('utenza con un immobile localizzabile e uno no: punto solo sul primo, nessuna voce ungeolocated', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([
      {
        id: 22,
        utility_id: 'UT-22',
        latitude: null,
        longitude: null,
        assets: [
          { id: 1, address: 'Via A', latitude: '42.1', longitude: '14.1' },
          { id: 2, address: null },
        ],
      },
    ]);

    const { points, ungeolocated } = await service.getPoints({});

    expect(points.map((p) => p.assetId)).toEqual([1]);
    expect(ungeolocated).toEqual([]);
  });

  it('utenza senza posizione su nessun immobile compare una sola volta in ungeolocated', async () => {
    assetRepo.find.mockResolvedValue([]);
    utilityRepo.find.mockResolvedValue([
      {
        id: 23,
        utility_id: 'UT-23',
        latitude: null,
        longitude: null,
        assets: [
          { id: 1, address: 'Via A' },
          { id: 2, address: null },
        ],
      },
    ]);

    const { ungeolocated } = await service.getPoints({});

    expect(ungeolocated).toEqual([
      { id: 23, type: 'utility', name: 'UT-23', reason: 'geocode_failed' },
    ]);
  });
});
