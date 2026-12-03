import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, ObjectLiteral, Repository } from 'typeorm';
import { AuditLog, AuditAction, AccessChannel, ACCESS_ENTITY } from './entity/audit-log.entity';
import { QueryAuditLogDto } from './dto/query-audit-log.dto';
import { Asset } from '@apis/asset/entity/asset.entity';
import { Utility } from '@apis/utility/entity/utility.entity';

export interface AuditFieldChange {
  fieldName: string;
  oldValue: unknown;
  newValue: unknown;
  oldLabel?: string | null;
  newLabel?: string | null;
}

export interface RecordChangeInput {
  entityName: string;
  entityId: number;
  action: AuditAction;
  userId: number;
  fields?: AuditFieldChange[];
}

export type AuditLogEntryWithLabel = AuditLog & { entity_label: string | null };

export interface AuditLogQueryResult {
  items: AuditLogEntryWithLabel[];
  total: number;
  page: number;
  pageSize: number;
}

@Injectable()
export class AuditLogService {
  // Risolve entity_id a un'etichetta leggibile per la colonna "ID record"
  // del log globale — mappa esplicita, stesso principio delle label FK già
  // usate per i diff (mai euristica su nomi colonna). Solo le entità con un
  // dialog di dettaglio wired lato frontend (Task 10/11) hanno un resolver:
  // per le altre l'id numerico resta l'unica cosa mostrabile.
  private readonly entityLabelResolvers: Record<
    string,
    { repo: Repository<ObjectLiteral>; field: string }
  >;

  constructor(
    @InjectRepository(AuditLog)
    private readonly repo: Repository<AuditLog>,
    @InjectRepository(Asset)
    private readonly assetRepo: Repository<Asset>,
    @InjectRepository(Utility)
    private readonly utilityRepo: Repository<Utility>,
  ) {
    this.entityLabelResolvers = {
      assets: { repo: this.assetRepo, field: 'asset_name' },
      utilities: { repo: this.utilityRepo, field: 'utility_id' },
    };
  }

  async record(input: RecordChangeInput): Promise<void> {
    if (input.action === AuditAction.UPDATE) {
      if (!input.fields || input.fields.length === 0) return;
      const rows = input.fields.map((f) =>
        this.repo.create({
          entity_name: input.entityName,
          entity_id: input.entityId,
          action: input.action,
          field_name: f.fieldName,
          old_value: this.stringify(f.oldValue),
          new_value: this.stringify(f.newValue),
          old_label: f.oldLabel ?? null,
          new_label: f.newLabel ?? null,
          user_id: input.userId,
        }),
      );
      await this.repo.save(rows);
      return;
    }

    await this.repo.save([
      this.repo.create({
        entity_name: input.entityName,
        entity_id: input.entityId,
        action: input.action,
        field_name: null,
        old_value: null,
        new_value: null,
        old_label: null,
        new_label: null,
        user_id: input.userId,
      }),
    ]);
  }

  // Login, logout o scadenza per inattività: una riga senza field_name, quindi
  // esclusa dalla pulizia periodica (purgeOlderThan).
  async recordAccess(
    userId: number,
    action: AuditAction.LOGIN | AuditAction.LOGOUT | AuditAction.TIMEOUT,
    channel: AccessChannel | null = null,
  ): Promise<void> {
    await this.repo.save(
      this.repo.create({
        entity_name: ACCESS_ENTITY,
        entity_id: userId,
        action,
        field_name: null,
        old_value: null,
        new_value: channel,
        old_label: null,
        new_label: null,
        user_id: userId,
      }),
    );
  }

  async search(filters: QueryAuditLogDto): Promise<AuditLogQueryResult> {
    const page = filters.page ?? 1;
    const pageSize = filters.pageSize ?? 10;

    const qb = this.repo
      .createQueryBuilder('audit_logs')
      .leftJoinAndSelect('audit_logs.user', 'user');

    // Senza entità: tutte le righe (modifiche e accessi).
    if (filters.entity) {
      qb.andWhere('audit_logs.entity_name = :entityName', { entityName: filters.entity });
    }

    if (filters.entityId !== undefined) {
      qb.andWhere('audit_logs.entity_id = :entityId', { entityId: filters.entityId });
    }
    if (filters.userId !== undefined) {
      qb.andWhere('audit_logs.user_id = :userId', { userId: filters.userId });
    }
    if (filters.dateFrom) {
      qb.andWhere('audit_logs.created_at >= :dateFrom', { dateFrom: filters.dateFrom });
    }
    if (filters.dateTo) {
      // Solo data ('AAAA-MM-GG') = giorno compreso fino a mezzanotte.
      if (/^\d{4}-\d{2}-\d{2}$/.test(filters.dateTo)) {
        qb.andWhere('audit_logs.created_at < DATE_ADD(:dateTo, INTERVAL 1 DAY)', {
          dateTo: filters.dateTo,
        });
      } else {
        qb.andWhere('audit_logs.created_at <= :dateTo', { dateTo: filters.dateTo });
      }
    }

    qb.orderBy('audit_logs.created_at', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [items, total] = await qb.getManyAndCount();
    const labelsByEntity = new Map<string, Map<number, string>>();
    for (const entityName of new Set(items.map((item) => item.entity_name))) {
      const ids = items
        .filter((item) => item.entity_name === entityName)
        .map((item) => item.entity_id);
      labelsByEntity.set(entityName, await this.resolveEntityLabels(entityName, ids));
    }
    const itemsWithLabel: AuditLogEntryWithLabel[] = items.map((item) => ({
      ...item,
      entity_label: labelsByEntity.get(item.entity_name)?.get(item.entity_id) ?? null,
    }));
    return { items: itemsWithLabel, total, page, pageSize };
  }

  private async resolveEntityLabels(
    entityName: string,
    ids: number[],
  ): Promise<Map<number, string>> {
    const map = new Map<number, string>();
    const resolver = this.entityLabelResolvers[entityName];
    if (!resolver || ids.length === 0) return map;

    const uniqueIds = Array.from(new Set(ids));
    const rows = await resolver.repo.find({ where: { id: In(uniqueIds) } as never });
    for (const row of rows) {
      const record = row as unknown as Record<string, unknown>;
      const value = record[resolver.field];
      if (value !== null && value !== undefined) {
        map.set(record.id as number, String(value));
      }
    }
    return map;
  }

  async purgeOlderThan(days: number): Promise<number> {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const result = await this.repo
      .createQueryBuilder()
      .delete()
      .from(AuditLog)
      .where('field_name IS NOT NULL AND created_at < :cutoff', { cutoff })
      .execute();
    return result.affected ?? 0;
  }

  private stringify(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    return String(value);
  }
}
