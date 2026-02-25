import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  CurrentUser,
  CurrentUserDecorator,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { UpdateWorkOrderCardPrefsDto } from './dto/update-work-order-card-prefs.dto';
import { UpdateWorkflowUiPrefsDto } from './dto/update-workflow-ui-prefs.dto';
import { UsersService } from './users.service';

@Controller('users/me/work-order-card-prefs')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN', 'MECHANIC')
export class UsersWorkOrderCardPrefsController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  get(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.usersService.getWorkOrderCardPrefs(tenantId, user.userId);
  }

  @Put()
  update(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkOrderCardPrefsDto,
  ) {
    return this.usersService.updateWorkOrderCardPrefs(tenantId, user.userId, dto);
  }

  @Post('reset')
  reset(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.usersService.resetWorkOrderCardPrefs(tenantId, user.userId);
  }

  @Put('workflow-ui')
  updateWorkflowUi(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkflowUiPrefsDto,
  ) {
    return this.usersService.updateWorkflowUiPrefs(tenantId, user.userId, dto);
  }

  @Post('workflow-ui/reset')
  resetWorkflowUi(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.usersService.resetWorkflowUiPrefs(tenantId, user.userId);
  }
}
