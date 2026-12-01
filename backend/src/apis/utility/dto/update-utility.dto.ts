import {
  IsArray,
  IsOptional,
  IsString,
  IsInt,
  MaxLength,
  IsBoolean,
  IsNumber,
  IsEnum,
  Min,
} from 'class-validator';
import { Phase } from '../../shared/enum/user.enums';
import { AreraCategory, GasUseCategory } from '../arera-category';
import { MeterClass, MeterReadingMode } from '../meter-info';
import { InternetTechnology } from '../internet-technology';
import { DateOnly } from '@/common/decorators/date-only.decorator';
import { EmptyToNull, NullableNumber } from '@/common/decorators/empty-to-null.decorator';
import { Transform } from 'class-transformer';

export class UpdateUtilityDto {
  @IsOptional()
  id?: number;

  @IsOptional()
  @IsInt()
  utility_type_id_fk?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  utility_id?: string;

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

  @IsOptional()
  @IsBoolean()
  meter_removed?: boolean;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : Number(value)))
  @IsNumber()
  @Min(0)
  reported_consumption_year?: number | null;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : Number(value)))
  @IsNumber()
  @Min(0)
  estimated_annual_consumption?: number | null;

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
  @IsArray({ message: 'Gli immobili associati devono essere un array.' })
  @IsInt({ each: true, message: 'Ogni immobile associato deve essere un ID intero.' })
  asset_ids?: number[];

  // Impianti a servizio dei quali è l'utenza (almeno un immobile o un impianto).
  @IsOptional()
  @IsArray({ message: 'Gli impianti associati devono essere un array.' })
  @IsInt({ each: true, message: 'Ogni impianto associato deve essere un ID intero.' })
  plant_ids?: number[];

  @IsOptional()
  @IsInt()
  budget_chapter_code_fk?: number | null;

  @IsOptional()
  create_date?: string;

  @IsOptional()
  update_date?: string;

  @IsOptional()
  @IsInt()
  created_by_user_id?: number;

  @IsOptional()
  @IsInt()
  updated_by_user_id?: number;

  @IsOptional()
  @IsBoolean()
  deleted?: boolean;
}
