import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '@core/auth/decorators/roles.decorator';
import { CurrentUser, ICurrentUser } from '@/core/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '@/core/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@/core/auth/guards/roles.guard';
import { HardTypeEnum } from '@apis/utility-types/enum/hard-type.enum';
import { ForecastAgreementSettingDto } from './dto/forecast-agreement-setting.dto';
import { ForecastContractSettingDto } from './dto/forecast-contract-setting.dto';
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

  // Parametri di un contratto; `type` = vista restituita (MIXED ammesso).
  @Roles('Admin', 'Operatore')
  @Put('contracts/:id/settings')
  setContractSetting(
    @Param('id', ParseIntPipe) id: number,
    @Query('type') type: string,
    @Body() dto: ForecastContractSettingDto,
    @CurrentUser() user: ICurrentUser,
  ): Promise<TypeView> {
    assertType(type, true);
    return this.service.setContractSetting(
      id,
      {
        usage_increase_pct: dto.usage_increase_pct,
        fee_annual: dto.fee_annual,
        fee_increase_pct: dto.fee_increase_pct,
        excluded: dto.excluded,
      },
      user.id,
      type,
    );
  }

  @Roles('Admin', 'Operatore')
  @Put('agreements/:id/settings')
  setAgreementSetting(
    @Param('id', ParseIntPipe) id: number,
    @Query('type') type: string,
    @Body() dto: ForecastAgreementSettingDto,
    @CurrentUser() user: ICurrentUser,
  ): Promise<TypeView> {
    assertType(type, true);
    return this.service.setAgreementSetting(
      id,
      {
        price_current: dto.price_current,
        price_next: dto.price_next,
        usage_increase_pct: dto.usage_increase_pct,
      },
      user.id,
      type,
    );
  }

  @Roles('Admin', 'Operatore')
  @Post('recalc')
  recalc(): { queued: true } {
    this.service.requestRefresh();
    return { queued: true };
  }
}
