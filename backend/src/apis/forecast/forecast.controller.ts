import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '@core/auth/decorators/roles.decorator';
import { CurrentUser, ICurrentUser } from '@/core/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '@/core/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@/core/auth/guards/roles.guard';
import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import { ForecastChapterSettingDto } from './dto/forecast-chapter-setting.dto';
import { ForecastSettingDto } from './dto/forecast-setting.dto';
import {
  ForecastService,
  type ForecastSummary,
  type TypeView,
  type UtilityForecast,
} from './forecast.service';

const TYPES: string[] = Object.values(HardTypeEnum);

function assertType(value: string, allowMixed: boolean): void {
  if (!TYPES.includes(value) && !(allowMixed && value === 'MIXED')) {
    throw new BadRequestException('Tipo di utenza non valido.');
  }
}

// Fabbisogno per tipo di utenza (pagina «Fabbisogno»). Letture per tutti i
// ruoli; impostazioni e ricalcolo a mano per Admin e Operatore.
@Controller('forecast')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ForecastController {
  constructor(private readonly service: ForecastService) {}

  @Get()
  summary(): Promise<ForecastSummary> {
    return this.service.summary();
  }

  @Get('types/:hardType')
  type(@Param('hardType') hardType: string): Promise<TypeView> {
    assertType(hardType, true);
    return this.service.typeView(hardType);
  }

  @Get('chapters/:id')
  chapter(@Param('id', ParseIntPipe) id: number): Promise<UtilityForecast[]> {
    return this.service.chapterUtilities(id);
  }

  @Roles('Admin', 'Operatore')
  @Put('settings/:hardType')
  setSetting(
    @Param('hardType') hardType: string,
    @Body() dto: ForecastSettingDto,
    @CurrentUser() user: ICurrentUser,
  ): Promise<TypeView> {
    assertType(hardType, false);
    return this.service.setSetting(
      hardType,
      { unit_price: dto.unit_price, increase_pct: dto.increase_pct },
      user.id,
    );
  }

  @Roles('Admin', 'Operatore')
  @Put('chapters/:id/settings')
  setChapterSetting(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ForecastChapterSettingDto,
    @CurrentUser() user: ICurrentUser,
  ): Promise<TypeView> {
    return this.service.setChapterSetting(
      id,
      { fee_annual: dto.fee_annual, fee_increase_pct: dto.fee_increase_pct },
      user.id,
    );
  }

  @Roles('Admin', 'Operatore')
  @Post('recalc')
  recalc(): { queued: true } {
    this.service.requestRefresh();
    return { queued: true };
  }
}
