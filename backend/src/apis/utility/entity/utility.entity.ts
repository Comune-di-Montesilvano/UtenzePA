import { ChapterSource } from '@apis/spending-destinations/chapter-source.enum';
import { InternetTechnology } from '../internet-technology';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CostStatus } from '@apis/utility/cost-status';

import { Contract } from '@apis/contracts/entity/contract.entity';
import { ThirdParty } from '@apis/third-parties/entity/third-party.entity';
import { Asset } from '../../asset/entity/asset.entity';
import { Plant } from '@apis/plants/entity/plant.entity';
import { BudgetChapter } from '../../budget-chapters/entity/budgetChapter.entity';
import { UtilityType } from '../../utility-types/entity/utility_type.entity';
import { AreraCategory, GasUseCategory } from '../arera-category';
import { MeterClass, MeterReadingMode } from '../meter-info';
import { SystemUser } from '../../system-users/entity/system-user.entity';
import { Phase } from '../../shared/enum/user.enums';
import { EstimateSource } from '@apis/utility-consumptions/enum/estimate-source.enum';

// Codice (POD/PDR/numero di linea) unico tra le non cancellate: indice
// funzionale della migration UtilityCodeUnique, gestito a mano.
@Index('UQ_utilities_code', { synchronize: false })
@Entity('utilities')
export class Utility {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ type: 'int' })
  utility_type_id_fk: number;

  @Column({ length: 20 })
  utility_id: string;

  @Column({ length: 255, nullable: true })
  utility_code: string;

  @Column({ length: 255, nullable: true })
  meter_number: string;

  @Column({ length: 255, nullable: true })
  supplier_address: string;

  @Column({ type: 'boolean', default: false, nullable: true })
  supply_active: boolean;

  @Column({ type: 'boolean', default: false, nullable: true })
  meter_removed: boolean;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  reported_consumption_year: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  actual_consumption: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  estimated_annual_consumption: number;

  // Origine della stima annua: MANUAL (inserita dall'utente, valida 12 mesi
  // da estimated_consumption_set_at), HISTORY (calcolata dallo storico
  // consumi), NONE (nessun dato). Vedi ConsumptionRecalcService.
  @Column({ type: 'enum', enum: EstimateSource, default: EstimateSource.NONE })
  estimated_consumption_source: EstimateSource;

  @Column({ type: 'datetime', nullable: true })
  estimated_consumption_set_at: Date | null;

  // Giorni degli ultimi 365 coperti da dati reali: actual_consumption è
  // parziale se < 365.
  @Column({ type: 'int', default: 0 })
  actual_consumption_coverage_days: number;

  // Deposito cauzionale versato per questo punto di fornitura (es. ACA lo
  // chiede per contatore): dato dell'utenza, non del contratto.
  // null = non noto (prima 0 di default, indistinguibile da "nessun deposito").
  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  security_deposit: number | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  power_kw_electric: number;

  @Column({ length: 100, nullable: true })
  voltage_kw_electric: string;

  // Codice impianto del fornitore di energia (uno per POD, stabile tra i
  // rinnovi annuali del contratto). Solo utenze elettriche.
  @Column({ type: 'varchar', length: 50, nullable: true })
  supplier_plant_code: string | null;

  @Column({
    type: 'enum',
    enum: Phase,
    default: null,
  })
  phase_type_electric: Phase;

  @Column({ type: 'varchar', length: 20, nullable: true })
  latitude: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  longitude: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @Column({ length: 255, nullable: true })
  wbs_gas_element: string;

  @Column({ type: 'date', nullable: true })
  water_concession: string;

  @Column({ type: 'enum', enum: AreraCategory, nullable: true })
  arera_category: AreraCategory | null;

  // Solo utenze gas: C1–C5, T1, T2.
  @Column({ type: 'enum', enum: GasUseCategory, nullable: true })
  gas_use_category: GasUseCategory | null;

  // Solo utenze gas: G4…G1000.
  @Column({ type: 'enum', enum: MeterClass, nullable: true })
  meter_class: MeterClass | null;

  // Teleletto o lettura manuale; null = non noto. Tutti i tipi tranne Internet.
  @Column({ type: 'enum', enum: MeterReadingMode, nullable: true })
  meter_reading_mode: MeterReadingMode | null;

  // null = non noto.
  @Column({ type: 'boolean', nullable: true })
  disconnectable: boolean | null;

  // Voltura: a chi è intestata ora l'utenza (null = Comune). Lo stato
  // "a carico di" si calcola confrontandola con i contratti immobiliari
  // (cost-status.ts).
  @Column({ type: 'int', nullable: true })
  transferred_to_third_party_id: number | null;

  @ManyToOne(() => ThirdParty, { nullable: true })
  @JoinColumn({
    name: 'transferred_to_third_party_id',
    foreignKeyConstraintName: 'FK_utilities_transferred_to',
  })
  transferredTo: ThirdParty | null;

  @Column({ type: 'date', nullable: true })
  transferred_on: string | null;

  // "A carico di" calcolato dallo storico (apis/utility-supply), salvato per
  // filtrare in SQL. pending_since = da quando c'è qualcosa in sospeso.
  @Column({ type: 'varchar', length: 20, default: 'COMUNE' })
  cost_status: CostStatus;

  @Column({ type: 'date', nullable: true })
  pending_since: string | null;

  // Vita dell'utenza, distinta da quella del contratto di fornitura (es. più
  // linee dello stesso contratto attivate in date diverse).
  @Column({ type: 'date', nullable: true })
  activated_on: string | null;

  @Column({ type: 'date', nullable: true })
  ceased_on: string | null;

  // Connettività: dati tecnici della linea.
  @Column({ type: 'enum', enum: InternetTechnology, nullable: true })
  internet_technology: InternetTechnology | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  download_mbps: number | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  upload_mbps: number | null;

  // Banda minima garantita.
  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  guaranteed_mbps: number | null;

  @Column({ type: 'boolean', nullable: true })
  modem_included: boolean | null;

  @Column({ type: 'boolean', nullable: true })
  static_ip: boolean | null;

  @CreateDateColumn({ type: 'timestamp' })
  create_date: string;

  @UpdateDateColumn({ type: 'timestamp' })
  update_date: string;

  @Column({ name: 'created_by_user_id' })
  @Index()
  created_by_user_id: number;

  @Column({ name: 'updated_by_user_id' })
  updated_by_user_id: number;

  @Column({ type: 'boolean', default: false, nullable: true })
  deleted: boolean;

  @ManyToOne(() => SystemUser)
  @JoinColumn({ name: 'created_by_user_id' })
  created_by: SystemUser;

  @ManyToOne(() => SystemUser)
  @JoinColumn({ name: 'updated_by_user_id' })
  updated_by: SystemUser;

  // Facoltativo (es. utenze di un contratto a titolo gratuito).
  @Column({ type: 'int', nullable: true })
  budget_chapter_code_fk: number | null;

  // DERIVED = capitolo ricavato dalla destinazione (scritto dal ricalcolo), MANUAL = a mano.
  @Column({ type: 'varchar', length: 10, default: ChapterSource.MANUAL })
  chapter_source: ChapterSource;

  @ManyToOne(() => UtilityType, (type) => type.utilities)
  @JoinColumn({ name: 'utility_type_id_fk', referencedColumnName: 'id' })
  utilityType: UtilityType;

  // Immobili serviti da questa utenza (N:N, collegamento informativo — la
  // contabilità resta sul capitolo di spesa della fattura, nessuna
  // ripartizione costi). Tabella ponte utility_assets.
  @ManyToMany(() => Asset, (asset) => asset.utilities)
  @JoinTable({
    name: 'utility_assets',
    joinColumn: { name: 'utility_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'asset_id', referencedColumnName: 'id' },
  })
  assets: Asset[];

  // Impianti a servizio dei quali è questa utenza (N:N, tabella ponte
  // utility_plants): fontana, punto luce, centrale termica…
  @ManyToMany(() => Plant, (plant) => plant.utilities)
  @JoinTable({
    name: 'utility_plants',
    joinColumn: { name: 'utility_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'plant_id', referencedColumnName: 'id' },
  })
  plants: Plant[];

  @ManyToOne(() => BudgetChapter, (chapter) => chapter.utilities)
  @JoinColumn({ name: 'budget_chapter_code_fk', referencedColumnName: 'id' })
  budgetChapter: BudgetChapter;

  @ManyToMany(() => Contract, (contract) => contract.utilities)
  contratti: Contract[];
}
