import {
  Body,
  Controller,
  Get,
  Put,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { UpdateTenantSettingsDto } from './dto/update-tenant-settings.dto';
import { SettingsService } from './settings.service';

@Controller('settings')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  get(@TenantId() tenantId: string) {
    return this.settingsService.getOrCreateByTenant(tenantId);
  }

  @Get('appearance')
  @Roles()
  getAppearance(@TenantId() tenantId: string) {
    return this.settingsService.getAppearanceByTenant(tenantId);
  }

  /** Tarifa por defecto para quien añade mano de obra (el asistente la propone). Solo lectura. */
  @Get('labor-defaults')
  @Roles('ADMIN', 'MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION')
  getLaborDefaults(@TenantId() tenantId: string) {
    return this.settingsService.getLaborDefaultsByTenant(tenantId);
  }

  @Put()
  update(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateTenantSettingsDto,
  ) {
    return this.settingsService.upsertByTenant(tenantId, dto);
  }
}
