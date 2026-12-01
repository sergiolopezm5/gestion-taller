import { Body, Controller, Get, Patch, Post, UseGuards, ValidationPipe } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { AiSettingsService } from '../ai/ai-settings.service';
import { EstimateRequestDto, UpdateAiSettingsDto } from './dto/estimations.dto';
import { EstimationsService } from './estimations.service';

const ESTIMATE_ROLES: Role[] = ['ADMIN', 'RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC'];

@Controller()
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class EstimationsController {
  constructor(
    private readonly estimations: EstimationsService,
    private readonly aiSettings: AiSettingsService,
  ) {}

  /** Tiempo sugerido por trabajo: histórico propio, plantilla o IA. */
  @Post('estimations')
  @Roles(...ESTIMATE_ROLES)
  estimate(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true })) dto: EstimateRequestDto,
  ) {
    return this.estimations.estimate(tenantId, dto);
  }

  @Get('ai-settings')
  @Roles('ADMIN')
  getAiSettings(@TenantId() tenantId: string) {
    return this.aiSettings.get(tenantId);
  }

  @Patch('ai-settings')
  @Roles('ADMIN')
  updateAiSettings(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true })) dto: UpdateAiSettingsDto,
  ) {
    return this.aiSettings.update(tenantId, dto);
  }

  @Post('ai-settings/test')
  @Roles('ADMIN')
  testAiSettings(@TenantId() tenantId: string) {
    return this.aiSettings.test(tenantId);
  }
}
