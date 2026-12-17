import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { toDay } from '@apis/utility-consumptions/consumption-calculator';
import { costsWindow, CostsPeriodDto } from './costs-period.dto';

describe('CostsPeriodDto', () => {
  const dto = (from: unknown, to: unknown): CostsPeriodDto =>
    plainToInstance(CostsPeriodDto, { from, to });

  it('accetta due date AAAA-MM-GG', async () => {
    expect(await validate(dto('2026-01-01', '2026-12-31'))).toEqual([]);
  });

  it('rifiuta date mancanti o malformate', async () => {
    expect(await validate(dto(undefined, '2026-12-31'))).not.toEqual([]);
    expect(await validate(dto('01/01/2026', '2026-12-31'))).not.toEqual([]);
  });

  it('costsWindow dà i giorni del periodo', () => {
    expect(costsWindow(dto('2026-01-01', '2026-12-31'))).toEqual({
      start: toDay('2026-01-01'),
      end: toDay('2026-12-31'),
    });
  });

  it('costsWindow rifiuta «dal» dopo «al»', () => {
    expect(() => costsWindow(dto('2026-12-31', '2026-01-01'))).toThrow(BadRequestException);
  });

  it('costsWindow rifiuta periodi oltre 10 anni', () => {
    expect(() => costsWindow(dto('2015-01-01', '2026-12-31'))).toThrow(BadRequestException);
    expect(costsWindow(dto('2017-01-01', '2026-12-31')).start).toBe(toDay('2017-01-01'));
  });
});
