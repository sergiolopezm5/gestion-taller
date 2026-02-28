import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { UsersService } from './users.service';

@Controller('users/assignable')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN', 'MECHANIC')
export class UsersAssignableController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.usersService.listAssignableUsers(tenantId);
  }
}
