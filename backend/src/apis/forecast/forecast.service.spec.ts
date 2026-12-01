import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import { ForecastService } from './forecast.service';

// Coda dei ricalcoli: il calcolo vero (query) è sostituito da un giro finto
// che si può tenere aperto.
class TestService extends ForecastService {
  runs = 0;
  fail = false;
  gate: Promise<void> = Promise.resolve();
  protected override async computeAndStore(): Promise<void> {
    this.runs++;
    await this.gate;
    if (this.fail) throw new Error('giro fallito');
  }
}

const flush = () => new Promise((r) => setImmediate(r));

describe('ForecastService (coda dei ricalcoli)', () => {
  let repo: { delete: jest.Mock; upsert: jest.Mock; find: jest.Mock };
  let service: TestService;

  beforeEach(() => {
    repo = {
      delete: jest.fn().mockResolvedValue(undefined),
      upsert: jest.fn().mockResolvedValue(undefined),
      find: jest.fn().mockResolvedValue([]),
    };
    service = new TestService({} as never, repo as never, repo as never, repo as never);
  });

  it('due richieste durante un giro: un solo giro dopo', async () => {
    let release!: () => void;
    service.gate = new Promise((r) => (release = r));
    const first = service.refresh();
    await flush();
    expect(service.runs).toBe(1);
    service.requestRefresh();
    service.requestRefresh();
    release();
    await first;
    await service.refresh();
    expect(service.runs).toBe(2);
  });

  it('un giro fallito non blocca il successivo', async () => {
    service.fail = true;
    await expect(service.refresh()).rejects.toThrow('giro fallito');
    service.fail = false;
    await expect(service.refresh()).resolves.toBeUndefined();
    expect(service.runs).toBe(2);
  });

  it('impostazioni: salva e ricalcola; tutto null = riga tolta', async () => {
    const view = jest
      .spyOn(service as never as { view: () => Promise<unknown> }, 'view')
      .mockResolvedValue({ hard_type: 'INTERNET' });
    (service as unknown as { last: unknown }).last = {};
    await service.setSetting('INTERNET', { unit_price: 25, increase_pct: null }, 7);
    expect(repo.upsert).toHaveBeenCalledWith(
      {
        hard_type: HardTypeEnum.INTERNET,
        unit_price: 25,
        increase_pct: null,
        updated_by_user_id: 7,
      },
      ['hard_type'],
    );
    expect(service.runs).toBe(1);
    await service.setSetting('INTERNET', { unit_price: null, increase_pct: null }, 7);
    expect(repo.delete).toHaveBeenCalledWith({ hard_type: HardTypeEnum.INTERNET });
    expect(service.runs).toBe(2);
    expect(view).toHaveBeenCalledTimes(2);
  });

  it('impostazioni su un tipo inesistente o Misti: 400', async () => {
    await expect(
      service.setSetting('MIXED', { unit_price: 1, increase_pct: null }, 7),
    ).rejects.toThrow('Tipo di utenza non valido.');
    expect(repo.upsert).not.toHaveBeenCalled();
  });
});
