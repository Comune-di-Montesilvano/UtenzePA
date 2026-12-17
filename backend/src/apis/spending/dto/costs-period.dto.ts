import { BadRequestException } from '@nestjs/common';
import { IsDefined } from 'class-validator';
import { DateOnly } from '@/common/decorators/date-only.decorator';
import { toDay } from '@apis/utility-consumptions/consumption-calculator';
import type { DayWindow } from '../chapter-utility-stats';

// Periodo di Costi e consumi (immobile, impianto): estremi inclusi.
export class CostsPeriodDto {
  @IsDefined({ message: 'Indica la data di inizio.' })
  @DateOnly()
  from: string;

  @IsDefined({ message: 'Indica la data di fine.' })
  @DateOnly()
  to: string;
}

// Al massimo 10 anni: oltre, il grafico e il calcolo giornaliero non servono.
export const MAX_COSTS_DAYS = 3653;

export function costsWindow(dto: CostsPeriodDto): DayWindow {
  const start = toDay(dto.from);
  const end = toDay(dto.to);
  if (end < start) throw new BadRequestException('Periodo non valido: «dal» è dopo «al».');
  if (end - start + 1 > MAX_COSTS_DAYS)
    throw new BadRequestException('Periodo non valido: al massimo 10 anni.');
  return { start, end };
}
