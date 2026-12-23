import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '@/core/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@/core/auth/guards/roles.guard';
import { SearchPlaceDto } from './dto/search-place.dto';
import { Place, PlaceType } from './place';
import { ProntopaTokenGuard } from './prontopa-token.guard';
import { OpenReportsResult, ProntopaService } from './prontopa.service';

// Chiamate DA ProntoPA: immobili e impianti su cui aprire una segnalazione.
@Controller('integration/places')
@UseGuards(ProntopaTokenGuard)
export class ProntopaPlacesController {
  constructor(private readonly service: ProntopaService) {}

  @Get()
  search(@Query() dto: SearchPlaceDto): Promise<Place[]> {
    return this.service.search(dto);
  }

  @Get(':type/:id')
  async get(
    @Param('type', new ParseEnumPipe(PlaceType)) type: PlaceType,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<Place> {
    const place = await this.service.findOne(type, id);
    if (!place) throw new NotFoundException('Immobile o impianto non trovato');
    return place;
  }
}

// Chiamate dalle schede: conteggio letto da ProntoPA al momento.
@Controller('prontopa')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProntopaReportsController {
  constructor(private readonly service: ProntopaService) {}

  @Get('open-reports/:type/:id')
  openReports(
    @Param('type', new ParseEnumPipe(PlaceType)) type: PlaceType,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<OpenReportsResult> {
    return this.service.openReports(type, id);
  }
}
