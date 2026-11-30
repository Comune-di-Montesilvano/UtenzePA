import { IsNumber, Max, Min, ValidateIf } from 'class-validator';

// Impostazioni del fabbisogno per un capitolo con canone. null esplicito =
// canone dalle fatture / nessun aumento; campo assente = 400. Limiti dalle
// colonne decimal(14,2) e decimal(6,2).
export class ForecastChapterSettingDto {
  @ValidateIf((o: ForecastChapterSettingDto) => o.fee_annual !== null)
  @IsNumber({}, { message: 'Il canone annuo deve essere un numero.' })
  @Min(0, { message: 'Il canone annuo non può essere negativo.' })
  @Max(999999999999, { message: 'Il canone annuo è troppo alto.' })
  fee_annual: number | null;

  @ValidateIf((o: ForecastChapterSettingDto) => o.fee_increase_pct !== null)
  @IsNumber({}, { message: "L'aumento del canone deve essere un numero." })
  @Min(-100, { message: "L'aumento del canone non può essere inferiore a -100 %." })
  @Max(1000, { message: "L'aumento del canone non può superare il 1000 %." })
  fee_increase_pct: number | null;
}
