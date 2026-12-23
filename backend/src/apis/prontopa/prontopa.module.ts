import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Asset } from '@apis/asset/entity/asset.entity';
import { Plant } from '@apis/plants/entity/plant.entity';
import { ProntopaPlacesController, ProntopaReportsController } from './prontopa.controller';
import { ProntopaService } from './prontopa.service';

@Module({
  imports: [TypeOrmModule.forFeature([Asset, Plant])],
  providers: [ProntopaService],
  controllers: [ProntopaPlacesController, ProntopaReportsController],
})
export class ProntopaModule {}
