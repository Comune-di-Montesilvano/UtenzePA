import { IsNumber, Max, Min, ValidateIf } from 'class-validator';

// Parametri del fabbisogno per una convenzione. Prezzi insieme o nessuno
// (controllo nel service); null esplicito = vuoto, campo assente = 400.
export class ForecastAgreementSettingDto {
  @ValidateIf((o: ForecastAgreementSettingDto) => o.price_current !== null)
  @IsNumber({}, { message: 'Il prezzo attuale deve essere un numero.' })
  @Min(0.000001, { message: 'Il prezzo attuale deve essere maggiore di zero.' })
  @Max(999999, { message: 'Il prezzo attuale non può superare 999999 €.' })
  price_current: number | null;

  @ValidateIf((o: ForecastAgreementSettingDto) => o.price_next !== null)
  @IsNumber({}, { message: "Il prezzo dell'anno prossimo deve essere un numero." })
  @Min(0.000001, { message: "Il prezzo dell'anno prossimo deve essere maggiore di zero." })
  @Max(999999, { message: "Il prezzo dell'anno prossimo non può superare 999999 €." })
  price_next: number | null;

  @ValidateIf((o: ForecastAgreementSettingDto) => o.usage_increase_pct !== null)
  @IsNumber({}, { message: "L'aumento delle bollette deve essere un numero." })
  @Min(-50, { message: "L'aumento delle bollette non può essere inferiore a -50 %." })
  @Max(200, { message: "L'aumento delle bollette non può superare il 200 %." })
  usage_increase_pct: number | null;
}
