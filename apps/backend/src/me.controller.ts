import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { Roles } from './common/decorators/roles.decorator';
import { RolesGuard } from './common/guards/roles.guard';
import { TenantGuard } from './common/guards/tenant.guard';
import { TenantId } from './common/decorators/tenant-id.decorator';
import {
  CurrentUser,
  CurrentUserDecorator,
} from './common/decorators/current-user.decorator';

@Controller('me')
export class MeController {
  @UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
  @Roles('SUPERADMIN', 'ADMIN', 'RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC')
  @Get()
  me(@CurrentUserDecorator() user: CurrentUser, @TenantId() tenantId: string) {
    return { user, tenantId };
  }
}
