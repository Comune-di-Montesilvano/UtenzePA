import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { CronjobsModule } from '@core/cronjobs/cronjobs.module';
import { APP_FILTER } from '@nestjs/core';
import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';
import { HealthModule } from '@apis/health/health.module';
import { InfisicalModule } from '@core/infisical/infisical.module';
import { MySqlModule } from '@core/database/mysql/mysql.module';
// import { CsvCheckerModule } from './csv-checker/csv-checker.module';
import { AuthMysqlModule } from '@apis/auth/auth.module';
import { SetupModule } from '@apis/setup/setup.module';
import { SystemUsersModule } from '@apis/system-users/system-users.module';
import { UtilityTypesModule } from '@apis/utility-types/utility-types.module';
import { AssetNaturesModule } from '@apis/asset-natures/asset-natures.module';
import { AssetFunctionsModule } from '@apis/asset-functions/asset-functions.module';
import { BudgetChaptersModule } from '@apis/budget-chapters/budget-chapters.module';
import { AssetsModule } from '@apis/asset/assets.module';
import { GeocodingModule } from '@apis/geocoding/geocoding.module';
import { MapModule } from '@apis/map/map.module';
import { UtilizerGrantModule } from '@apis/utilizer-grant/utilizer-grant.module';
import { UtilitiesModule } from '@apis/utility/utility.module';
import { UtilityConsumptionsModule } from '@apis/utility-consumptions/utility-consumptions.module';
import { InvoiceImportModule } from '@apis/invoice-import/invoice-import.module';
import { OutageNoticesModule } from '@apis/outage-notices/outage-notices.module';
import { UtilitySupplyModule } from '@apis/utility-supply/utility-supply.module';
import { BudgetChapterSpendingModule } from '@apis/budget-chapter-spending/budget-chapter-spending.module';
import { BudgetCommitmentsModule } from '@apis/budget-commitments/budget-commitments.module';
import { AccountingImportModule } from '@apis/accounting-import/accounting-import.module';
import { SpendingModule } from '@apis/spending/spending.module';
import { PlantsModule } from '@apis/plants/plants.module';
import { ComplexesModule } from '@apis/complexes/complexes.module';
import { AttachmentsModule } from '@apis/attachments/attachments.module';
import { ActTypesModule } from '@apis/act-types/act-types.module';
import { SpendingDestinationsModule } from '@apis/spending-destinations/spending-destinations.module';
import { ActsModule } from '@apis/acts/acts.module';
import { AnomaliesModule } from '@apis/anomalies/anomalies.module';
import { InvoicesModule } from '@apis/invoices/invoie.module';
import { ConsipAgreementModule } from '@apis/consip-agreement/consip-agreement.module';
import { ForecastModule } from '@apis/forecast/forecast.module';
import { SettingsModule } from '@apis/settings/settings.module';
import { ThirdPartiesModule } from '@apis/third-parties/third-parties.module';
import { BackupModule } from '@apis/backup/backup.module';
import { PhotosModule } from '@apis/photos/photos.module';
import { ContractsModule } from '@apis/contracts/contracts.module';
import { ProntopaModule } from '@apis/prontopa/prontopa.module';
import { AuditLogModule } from '@apis/audit-log/audit-log.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    InfisicalModule,
    SentryModule.forRoot(),
    ScheduleModule.forRoot(),
    CronjobsModule,
    HealthModule,
    MySqlModule,
    AuditLogModule,
    // CsvCheckerModule,
    AuthMysqlModule,
    SetupModule,
    SystemUsersModule,
    UtilityTypesModule,
    AssetNaturesModule,
    AssetFunctionsModule,
    BudgetChaptersModule,
    AssetsModule,
    GeocodingModule,
    MapModule,
    UtilizerGrantModule,
    UtilitiesModule,
    UtilityConsumptionsModule,
    InvoiceImportModule,
    OutageNoticesModule,
    UtilitySupplyModule,
    BudgetChapterSpendingModule,
    BudgetCommitmentsModule,
    AccountingImportModule,
    SpendingModule,
    PlantsModule,
    ComplexesModule,
    AttachmentsModule,
    ActTypesModule,
    SpendingDestinationsModule,
    ActsModule,
    AnomaliesModule,
    InvoicesModule,
    ConsipAgreementModule,
    ForecastModule,
    SettingsModule,
    ThirdPartiesModule,
    BackupModule,
    PhotosModule,
    ContractsModule,
    ProntopaModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: SentryGlobalFilter,
    },
  ],
})
export class AppModule {}
