import { IsNumber, Max, Min, ValidateIf } from 'class-validator';

// Impostazioni del fabbisogno per un tipo. null esplicito = valore proposto
// (prezzo) o nessun aumento; campo assente = 400 (un body vuoto non cancella
// per sbaglio). Limiti dalle colonne decimal(12,6) e decimal(6,2).
export class ForecastSettingDto {
  @ValidateIf((o: ForecastSettingDto) => o.unit_price !== null)
  @IsNumber({}, { message: 'Il costo unitario deve essere un numero.' })
  @Min(0.000001, { message: 'Il costo unitario deve essere maggiore di zero.' })
  @Max(999999, { message: 'Il costo unitario non può superare 999999 €.' })
  unit_price: number | null;

  @ValidateIf((o: ForecastSettingDto) => o.increase_pct !== null)
  @IsNumber({}, { message: "L'aumento deve essere un numero." })
  @Min(-50, { message: "L'aumento non può essere inferiore a -50 %." })
  @Max(200, { message: "L'aumento non può superare il 200 %." })
  increase_pct: number | null;
}
