import { IsBoolean, IsNumber, Max, Min, ValidateIf } from 'class-validator';

// Parametri del fabbisogno per un contratto. null esplicito = calcolato /
// nessun aumento; campo assente = 400. Limiti dalle colonne decimal.
export class ForecastContractSettingDto {
  @ValidateIf((o: ForecastContractSettingDto) => o.usage_increase_pct !== null)
  @IsNumber({}, { message: "L'aumento delle bollette deve essere un numero." })
  @Min(-50, { message: "L'aumento delle bollette non può essere inferiore a -50 %." })
  @Max(200, { message: "L'aumento delle bollette non può superare il 200 %." })
  usage_increase_pct: number | null;

  @ValidateIf((o: ForecastContractSettingDto) => o.fee_annual !== null)
  @IsNumber({}, { message: 'Il canone annuo deve essere un numero.' })
  @Min(0, { message: 'Il canone annuo non può essere negativo.' })
  @Max(999999999999, { message: 'Il canone annuo è troppo alto.' })
  fee_annual: number | null;

  @ValidateIf((o: ForecastContractSettingDto) => o.fee_increase_pct !== null)
  @IsNumber({}, { message: "L'aumento del canone deve essere un numero." })
  @Min(-100, { message: "L'aumento del canone non può essere inferiore a -100 %." })
  @Max(1000, { message: "L'aumento del canone non può superare il 1000 %." })
  fee_increase_pct: number | null;

  // Fuori dal fabbisogno: utenze, canoni e capitoli solo di questo contratto.
  @IsBoolean({ message: 'Il campo escluso deve essere vero o falso.' })
  excluded: boolean;
}
