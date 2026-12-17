import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '@/core/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@/core/auth/guards/roles.guard';
import {
  ChapterCommitment,
  ChapterInvoiceLine,
  BudgetWarning,
  ChapterSummary,
  SpendingService,
  YearSpending,
} from './spending.service';
import { ChapterYear, ChapterYearSummary } from './chapter-year';
import { ChapterUtilityStats, StatsPeriod } from './chapter-utility-stats';
import { BudgetCheckDto } from './dto/budget-check.dto';
import { CostsPeriodDto } from './dto/costs-period.dto';
import type { PerimeterCosts } from './perimeter-costs';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class SpendingController {
  constructor(private readonly service: SpendingService) {}

  @Get('utilities/:id/spending')
  utility(@Param('id', ParseIntPipe) id: number): Promise<YearSpending[]> {
    return this.service.forUtility(id);
  }

  // Costi e consumi (tab delle schede immobile e impianto).
  @Get('assets/:id/costs')
  assetCosts(
    @Param('id', ParseIntPipe) id: number,
    @Query() dto: CostsPeriodDto,
  ): Promise<PerimeterCosts> {
    return this.service.assetCosts(id, dto.from, dto.to);
  }

  // Solo la spesa del periodo (riepilogo della scheda immobile).
  @Get('assets/:id/spend')
  assetSpend(
    @Param('id', ParseIntPipe) id: number,
    @Query() dto: CostsPeriodDto,
  ): Promise<{ spend: number }> {
    return this.service.assetSpend(id, dto.from, dto.to);
  }

  @Get('plants/:id/costs')
  plantCosts(
    @Param('id', ParseIntPipe) id: number,
    @Query() dto: CostsPeriodDto,
  ): Promise<PerimeterCosts> {
    return this.service.plantCosts(id, dto.from, dto.to);
  }

  @Get('contracts/:id/chapters-summary')
  chapters(@Param('id', ParseIntPipe) id: number): Promise<ChapterSummary[]> {
    return this.service.chaptersSummary(id);
  }

  @Get('budget-chapters/:id/years')
  chapterYears(@Param('id', ParseIntPipe) id: number): Promise<ChapterYear[]> {
    return this.service.forChapter(id);
  }

  @Get('budget-chapters/:id/commitments')
  chapterCommitments(@Param('id', ParseIntPipe) id: number): Promise<ChapterCommitment[]> {
    return this.service.chapterCommitments(id);
  }

  @Get('budget-chapters/:id/invoice-lines')
  chapterLines(@Param('id', ParseIntPipe) id: number): Promise<ChapterInvoiceLine[]> {
    return this.service.chapterInvoiceLines(id);
  }

  // period = last12 (default) o un anno.
  @Get('budget-chapters/:id/utility-stats')
  chapterUtilityStats(
    @Param('id', ParseIntPipe) id: number,
    @Query('period') period?: string,
  ): Promise<ChapterUtilityStats & { years: number[] }> {
    let value: StatsPeriod = 'last12';
    if (period && period !== 'last12') {
      if (!/^\d{4}$/.test(period)) throw new BadRequestException('Periodo non valido');
      value = Number(period);
    }
    return this.service.chapterUtilityStats(id, value);
  }

  // Nessun @Roles: sola lettura, serve anche al Lettore che apre una fattura.
  @Post('spending/budget-check')
  budgetCheck(@Body() dto: BudgetCheckDto): Promise<BudgetWarning[]> {
    return this.service.budgetCheck(dto);
  }

  @Get('spending/chapters')
  chaptersYear(@Query('year', ParseIntPipe) year: number): Promise<ChapterYearSummary[]> {
    return this.service.chaptersYear(year);
  }
}
