import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@core/auth/guards/roles.guard';
import { Roles } from '@core/auth/decorators/roles.decorator';
import { AddRecipientDto } from './dto/add-recipient.dto';
import { UpdateOutageNoticesDto } from './dto/update-outage-notices.dto';
import { OutageNoticeRecipient } from './entity/outage-notice-recipient.entity';
import { OutageNoticesService, type OutageNoticesStatus } from './outage-notices.service';

@Controller('outage-notices')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('Admin')
export class OutageNoticesController {
  constructor(private readonly service: OutageNoticesService) {}

  @Get('status')
  status(): Promise<OutageNoticesStatus> {
    return this.service.getStatus();
  }

  @Patch()
  async update(@Body() dto: UpdateOutageNoticesDto): Promise<OutageNoticesStatus> {
    await this.service.setEnabled(dto.enabled);
    return this.service.getStatus();
  }

  // Giro immediato in background: l'esito si legge da GET status.
  @Post('run')
  async run(): Promise<OutageNoticesStatus> {
    if (!this.service.configured) {
      throw new BadRequestException('Casella degli avvisi non configurata.');
    }
    const status = await this.service.getStatus();
    if (status.forcedOff || !status.enabled) throw new BadRequestException('Funzione spenta.');
    if (this.service.isRunning) throw new BadRequestException('Lettura già in corso.');
    void this.service.runOnce();
    return { ...status, running: true };
  }

  @Get('recipients')
  recipients(): Promise<OutageNoticeRecipient[]> {
    return this.service.recipients();
  }

  @Post('recipients')
  addRecipients(@Body() dto: AddRecipientDto): Promise<{ added: string[]; skipped: string[] }> {
    return this.service.addRecipients(dto.email);
  }

  @Delete('recipients/:id')
  removeRecipient(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.removeRecipient(id);
  }

  @Post('test')
  sendTest(): Promise<void> {
    return this.service.sendTest();
  }
}
