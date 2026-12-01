import { Logger, Module, OnApplicationBootstrap, OnModuleInit, Optional } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CronJob } from 'cron';
import { BudgetCommitmentsModule } from '@apis/budget-commitments/budget-commitments.module';
import { CommitmentReconcileService } from '@apis/budget-commitments/commitment-reconcile.service';
import { ChapterDerivationService } from '@apis/spending-destinations/chapter-derivation.service';
import { ChapterForecast } from './entity/chapter-forecast.entity';
import { ForecastAgreementSetting } from './entity/forecast-agreement-setting.entity';
import { ForecastContractSetting } from './entity/forecast-contract-setting.entity';
import { ForecastSetting } from './entity/forecast-setting.entity';
import { ForecastController } from './forecast.controller';
import { ForecastService } from './forecast.service';
import { wireForecastRefresh } from './forecast-triggers';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChapterForecast,
      ForecastSetting,
      ForecastContractSetting,
      ForecastAgreementSetting,
    ]),
    BudgetCommitmentsModule,
  ],
  providers: [ForecastService],
  controllers: [ForecastController],
  exports: [ForecastService],
})
export class ForecastModule implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly reconcile: CommitmentReconcileService,
    private readonly forecast: ForecastService,
    @Optional() private readonly chapterDerivation?: ChapterDerivationService,
  ) {}

  onModuleInit() {
    wireForecastRefresh(this.forecast, this.reconcile, this.chapterDerivation);

    // Ogni notte, dopo consumi (3:00), capitoli ricavati (3:20), storico
    // utenze (3:30) e impegni (3:45). Orario italiano: il container è in UTC.
    const cronTime = process.env.FORECAST_CRON || '30 4 * * *';
    const job = new CronJob(
      cronTime,
      () => this.forecast.requestRefresh(),
      null,
      false,
      'Europe/Rome',
    );
    this.schedulerRegistry.addCronJob('forecast', job);
    job.start();
  }

  onApplicationBootstrap() {
    new Logger(ForecastModule.name).log('Calcolo del fabbisogno all’avvio');
    this.forecast.requestRefresh();
  }
}
