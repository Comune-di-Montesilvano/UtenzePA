import { ExecutionContext, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Asset } from '@apis/asset/entity/asset.entity';
import { Plant } from '@apis/plants/entity/plant.entity';
import { assetToPlace, Place, PlaceType, plantToPlace, searchPlaces } from './place';
import { ProntopaTokenGuard } from './prontopa-token.guard';
import { ProntopaService } from './prontopa.service';

const TOKEN = 'a'.repeat(40);
const place = (over: Partial<Place>): Place => ({
  type: PlaceType.ASSET,
  id: 1,
  name: 'Scuola Rodari',
  kind: 'Scuola',
  code: null,
  address: 'Via Costa 3',
  lat: 42.51,
  lng: 14.14,
  active: true,
  ...over,
});

describe('ProntoPA', () => {
  const env = process.env;
  beforeEach(() => {
    process.env = { ...env, PRONTOPA_TOKEN: TOKEN, PRONTOPA_URL: 'https://prontopa.test/' };
  });
  afterEach(() => {
    process.env = env;
    jest.restoreAllMocks();
  });

  describe('guard', () => {
    const run = (authorization?: string) =>
      new ProntopaTokenGuard().canActivate({
        switchToHttp: () => ({ getRequest: () => ({ headers: { authorization } }) }),
      } as unknown as ExecutionContext);

    it('segreto giusto: passa', () => expect(run(`Bearer ${TOKEN}`)).toBe(true));
    it.each([undefined, TOKEN, 'Bearer sbagliato', `Bearer ${TOKEN}x`])('%s: 401', (h) =>
      expect(() => run(h)).toThrow(UnauthorizedException),
    );
    it.each(['', 'corto'])('segreto «%s» non configurato: 404 anche se coincide', (t) => {
      process.env.PRONTOPA_TOKEN = t;
      expect(() => run(`Bearer ${t}`)).toThrow(NotFoundException);
    });
  });

  describe('ricerca', () => {
    const lontana = place({ id: 2, name: 'Asilo Città', address: 'Via Roma 1', lat: 42.6 });
    const senzaPunto = place({ id: 3, name: 'Archivio', lat: null, lng: null });
    const dismessa = place({ id: 4, active: false });
    const all = [senzaPunto, lontana, place({}), dismessa];

    it('tutte le parole, senza accenti né maiuscole, anche nell’indirizzo', () => {
      expect(searchPlaces(all, { q: 'CITTA roma', limit: 10 }).map((p) => p.id)).toEqual([2]);
      expect(searchPlaces(all, { q: 'rodari roma', limit: 10 })).toEqual([]);
    });
    it('vicini prima, senza posizione in fondo, dismessi esclusi', () => {
      const ids = searchPlaces(all, { lat: 42.51, lng: 14.14, limit: 10 }).map((p) => p.id);
      expect(ids).toEqual([1, 2, 3]);
    });
    it('rispetta il limite', () => expect(searchPlaces(all, { limit: 1 })).toHaveLength(1));
    it('filtro per tipo: legge solo quella tabella', async () => {
      const assets = { find: jest.fn().mockResolvedValue([]) };
      const plants = { find: jest.fn().mockResolvedValue([]) };
      const service = new ProntopaService(
        assets as unknown as Repository<Asset>,
        plants as unknown as Repository<Plant>,
      );
      await service.search({ type: PlaceType.ASSET, limit: 5000 });
      expect(assets.find).toHaveBeenCalledTimes(1);
      expect(plants.find).not.toHaveBeenCalled();
    });
  });

  it('immobile: solo dati del luogo, coordinate con la virgola', () => {
    const result = assetToPlace({
      id: 7,
      asset_name: 'Municipio',
      toponym: 'Piazza',
      address: 'Diaz',
      civic_number: '1',
      latitude: '42,5',
      longitude: '14.1',
      memo: 'riservato',
      status: 'Attivo',
    } as Asset);
    expect(result).toEqual({
      type: 'asset',
      id: 7,
      name: 'Municipio',
      kind: null,
      code: null,
      address: 'Piazza Diaz 1',
      lat: 42.5,
      lng: 14.1,
      active: true,
    });
  });

  it('impianto senza posizione propria: indirizzo e punto dell’immobile', () => {
    const result = plantToPlace({
      id: 9,
      type: 'THERMAL',
      code: 'ter_1',
      name: 'Centrale',
      status: 'ACTIVE',
      assets: [{ id: 7, address: 'Via Roma', latitude: '42.5', longitude: '14.1' }],
    } as unknown as Plant);
    expect(result).toMatchObject({ kind: 'Termico', address: 'Via Roma', lat: 42.5, lng: 14.1 });
  });

  describe('conteggio', () => {
    const service = new ProntopaService({} as Repository<Asset>, {} as Repository<Plant>);
    const reply = (body: unknown, status = 200) =>
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(JSON.stringify(body), { status }));

    it('legge aperte, tipologie e link', async () => {
      const fetchMock = reply({
        aperte: 3,
        url: 'https://prontopa.test/elenco',
        tipologie: [{ nome: 'Idrico', aperte: 3 }],
      });
      expect(await service.openReports(PlaceType.PLANT, 5)).toEqual({
        configured: true,
        reports: {
          open: 3,
          url: 'https://prontopa.test/elenco',
          types: [{ name: 'Idrico', open: 3 }],
        },
      });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://prontopa.test/api/patrimonio/plant/5/segnalazioni-aperte');
      expect(init).toMatchObject({
        redirect: 'error',
        headers: { Authorization: `Bearer ${TOKEN}` },
      });
    });
    it.each([
      ['errore', { message: 'no' }, 500],
      ['risposta diversa', { ok: true }, 200],
    ])('%s: non disponibile, mai zero', async (_label, body, status) => {
      reply(body, status);
      expect(await service.openReports(PlaceType.ASSET, 1)).toEqual({
        configured: true,
        reports: null,
      });
    });
    it('rete giù: non disponibile', async () => {
      jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ECONNREFUSED'));
      expect((await service.openReports(PlaceType.ASSET, 1)).reports).toBeNull();
    });
    it('non configurato: nessuna chiamata', async () => {
      process.env.PRONTOPA_URL = '';
      const fetchMock = reply({});
      expect(await service.openReports(PlaceType.ASSET, 1)).toEqual({
        configured: false,
        reports: null,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
