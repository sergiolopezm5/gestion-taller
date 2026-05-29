import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { IsBoolean, IsOptional } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { AdminService } from './admin.service';

class UpdateTenantFeaturesDto {
  @IsOptional()
  @IsBoolean()
  plateLookupAllowed?: boolean;
}

// Sin TenantGuard: estos endpoints son para el panel SaaS externo,
// no están ligados al tenant del token sino al :tenantId del path.
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPERADMIN')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('tenants')
  listTenants() {
    return this.adminService.listTenants();
  }

  @Patch('tenants/:tenantId/features')
  updateTenantFeatures(
    @Param('tenantId') tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateTenantFeaturesDto,
  ) {
    return this.adminService.updateTenantFeatures(tenantId, dto);
  }
}
