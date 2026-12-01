import { Type } from 'class-transformer';
import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsInt,
  MaxLength,
  IsBoolean,
  IsNumber,
  IsEnum,
  Min,
  ValidateNested,
} from 'class-validator';
import { Phase } from '../../shared/enum/user.enums';
import { AreraCategory, GasUseCategory } from '../arera-category';
import { MeterClass, MeterReadingMode } from '../meter-info';
import { InternetTechnology } from '../internet-technology';
import { DateOnly } from '@/common/decorators/date-only.decorator';
import { EmptyToNull, NullableNumber } from '@/common/decorators/empty-to-null.decorator';

// Riga di partenza dello storico: attiva (data indicata o non nota) oppure
// attivazione in sospeso (richiesta il …).
export class InitialSupplyDto {
  @IsBoolean()
  active: boolean;

  @IsOptional()
  @DateOnly()
  effective_on?: string | null;

  @IsOptional()
  @DateOnly()
  requested_on?: string | null;
}

export class CreateUtilityDto {
  @IsNotEmpty({ message: 'Il tipo di utenza è obbligatorio.' })
  @IsInt()
  utility_type_id_fk: number;

  @IsNotEmpty({ message: "Il codice identificativo dell'utenza è obbligatorio." })
  @IsString()
  @MaxLength(20)
  utility_id: string;

  // Almeno un immobile o un impianto: verificato nel service.
  @IsOptional()
  @IsArray({ message: 'Gli immobili associati devono essere un array.' })
  @IsInt({ each: true, message: 'Ogni immobile associato deve essere un ID intero.' })
  asset_ids?: number[];

  @IsOptional()
  @IsArray({ message: 'Gli impianti associati devono essere un array.' })
  @IsInt({ each: true, message: 'Ogni impianto associato deve essere un ID intero.' })
  plant_ids?: number[];

  // Facoltativo: senza capitolo l'utenza finisce tra le segnalazioni, salvo
  // contratto a titolo gratuito.
  @IsOptional()
  @IsInt()
  budget_chapter_code_fk?: number | null;

  @IsOptional()
  @EmptyToNull()
  @IsString()
  @MaxLength(255)
  utility_code?: string;

  @IsOptional()
  @EmptyToNull()
  @IsString()
  @MaxLength(255)
  meter_number?: string;

  @IsOptional()
  @EmptyToNull()
  @IsString()
  @MaxLength(255)
  supplier_address?: string;

  // Assente = attiva, data non nota.
  @IsOptional()
  @ValidateNested()
  @Type(() => InitialSupplyDto)
  initial_supply?: InitialSupplyDto;

  @IsOptional()
  @IsBoolean()
  meter_removed?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  reported_consumption_year?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  estimated_annual_consumption?: number;

  // Vuoto = non noto (null).
  @IsOptional()
  @NullableNumber()
  @IsNumber()
  @Min(0)
  security_deposit?: number | null;

  @IsOptional()
  @NullableNumber()
  @IsNumber()
  @Min(0)
  power_kw_electric?: number | null;

  @IsOptional()
  @EmptyToNull()
  @IsString()
  @MaxLength(100)
  voltage_kw_electric?: string;

  @IsOptional()
  @EmptyToNull()
  @IsString()
  @MaxLength(50)
  supplier_plant_code?: string | null;

  @IsOptional()
  @IsEnum(Phase)
  phase_type_electric?: Phase;

  @IsOptional()
  @EmptyToNull()
  @IsString()
  @MaxLength(20)
  latitude?: string;

  @IsOptional()
  @EmptyToNull()
  @IsString()
  @MaxLength(20)
  longitude?: string;

  @IsOptional()
  @EmptyToNull()
  @IsString()
  notes?: string;

  @IsOptional()
  @EmptyToNull()
  @IsString()
  @MaxLength(255)
  wbs_gas_element?: string;

  @IsOptional()
  @DateOnly()
  water_concession?: string;

  @IsOptional()
  @IsEnum(AreraCategory, { message: 'Tipologia ARERA non valida.' })
  arera_category?: AreraCategory | null;

  @IsOptional()
  @IsEnum(GasUseCategory, { message: "Categoria d'uso gas non valida." })
  gas_use_category?: GasUseCategory | null;

  @IsOptional()
  @IsEnum(MeterClass, { message: 'Classe del contatore non valida.' })
  meter_class?: MeterClass | null;

  @IsOptional()
  @IsEnum(MeterReadingMode, { message: 'Tipo di lettura del contatore non valido.' })
  meter_reading_mode?: MeterReadingMode | null;

  @IsOptional()
  @IsBoolean()
  disconnectable?: boolean | null;

  @IsOptional()
  @IsEnum(InternetTechnology, { message: 'Tecnologia della linea non valida.' })
  internet_technology?: InternetTechnology | null;

  // Mbit/s; vuoto = non noto (null).
  @IsOptional()
  @NullableNumber()
  @IsNumber()
  @Min(0)
  download_mbps?: number | null;

  @IsOptional()
  @NullableNumber()
  @IsNumber()
  @Min(0)
  upload_mbps?: number | null;

  @IsOptional()
  @NullableNumber()
  @IsNumber()
  @Min(0)
  guaranteed_mbps?: number | null;

  @IsOptional()
  @IsBoolean()
  modem_included?: boolean | null;

  @IsOptional()
  @IsBoolean()
  static_ip?: boolean | null;

  @IsOptional()
  @IsInt()
  created_by_user_id?: number;

  @IsOptional()
  @IsInt()
  updated_by_user_id?: number;
}
