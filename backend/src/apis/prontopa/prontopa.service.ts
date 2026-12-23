import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Asset } from '@apis/asset/entity/asset.entity';
import { Plant } from '@apis/plants/entity/plant.entity';
import { assetToPlace, Place, PlaceType, plantToPlace, searchPlaces } from './place';
import { SearchPlaceDto } from './dto/search-place.dto';
import { prontopaToken, prontopaUrl } from './prontopa-config';

const TIMEOUT_MS = 5000;
const DEFAULT_LIMIT = 20;

export interface OpenReports {
  open: number;
  url: string | null;
  types: { name: string; open: number }[];
}

// configured false = collegamento spento, la scheda non mostra nulla.
// reports null = ProntoPA non ha risposto: si dice, mai uno zero.
export interface OpenReportsResult {
  configured: boolean;
  reports: OpenReports | null;
}

const count = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;

function parseReports(body: unknown): OpenReports | null {
  const b = body as { aperte?: unknown; url?: unknown; tipologie?: unknown } | null;
  const open = count(b?.aperte);
  if (open === null || !Array.isArray(b?.tipologie)) return null;
  const types = (b.tipologie as { nome?: unknown; aperte?: unknown }[]).flatMap((t) => {
    const n = count(t?.aperte);
    return typeof t?.nome === 'string' && n !== null ? [{ name: t.nome, open: n }] : [];
  });
  const url = typeof b.url === 'string' && /^https?:\/\//i.test(b.url) ? b.url : null;
  return { open, url, types };
}

@Injectable()
export class ProntopaService {
  private readonly logger = new Logger(ProntopaService.name);

  constructor(
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
    @InjectRepository(Plant) private readonly plants: Repository<Plant>,
  ) {}

  // Anagrafe piccola (qualche migliaio di righe): filtro e distanza in memoria,
  // con le stesse regole di posizione della mappa.
  async search(dto: SearchPlaceDto): Promise<Place[]> {
    const [assets, plants] = await Promise.all([
      dto.type === PlaceType.PLANT
        ? []
        : this.assets.find({ where: { deleted: false }, relations: { assetFunction: true } }),
      dto.type === PlaceType.ASSET
        ? []
        : this.plants.find({ where: { deleted: false }, relations: { assets: true } }),
    ]);
    return searchPlaces([...assets.map(assetToPlace), ...plants.map(plantToPlace)], {
      ...dto,
      limit: dto.limit ?? DEFAULT_LIMIT,
    });
  }

  async findOne(type: PlaceType, id: number): Promise<Place | null> {
    if (type === PlaceType.ASSET) {
      const asset = await this.assets.findOne({
        where: { id, deleted: false },
        relations: { assetFunction: true },
      });
      return asset ? assetToPlace(asset) : null;
    }
    const plant = await this.plants.findOne({
      where: { id, deleted: false },
      relations: { assets: true },
    });
    return plant ? plantToPlace(plant) : null;
  }

  async openReports(type: PlaceType, id: number): Promise<OpenReportsResult> {
    const token = prontopaToken(process.env);
    const base = prontopaUrl(process.env);
    if (!token || !base) return { configured: false, reports: null };

    try {
      const response = await fetch(`${base}/api/patrimonio/${type}/${id}/segnalazioni-aperte`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // Un rinvio porterebbe il segreto altrove.
        redirect: 'error',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const reports = parseReports(await response.json());
      if (!reports) throw new Error('risposta non riconosciuta');
      return { configured: true, reports };
    } catch (error) {
      this.logger.warn(`Segnalazioni di ProntoPA non lette: ${(error as Error).message}`);
      return { configured: true, reports: null };
    }
  }
}
