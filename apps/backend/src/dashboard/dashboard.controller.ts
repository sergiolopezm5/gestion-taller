import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  CurrentUser,
  CurrentUserDecorator,
} from '../common/decorators/current-user.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { TenantGuard } from '../common/guards/tenant.guard';
import { DashboardService } from './dashboard.service';
import { GetDashboardDataQueryDto } from './dto/get-dashboard-data-query.dto';
import { UpdateDashboardConfigDto } from './dto/update-dashboard-config.dto';

@Controller('dashboard')
@UseGuards(JwtAuthGuard, TenantGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('config')
  getConfig(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.dashboardService.getConfig(
      tenantId,
      user.userId,
      user.role as Role,
    );
  }

  @Put('config')
  updateConfig(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateDashboardConfigDto,
  ) {
    return this.dashboardService.updateConfig(
      tenantId,
      user.userId,
      user.role as Role,
      dto.layout,
    );
  }

  @Post('config/reset')
  resetConfig(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.dashboardService.resetConfig(
      tenantId,
      user.userId,
      user.role as Role,
    );
  }

  @Get('data')
  getData(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: GetDashboardDataQueryDto,
  ) {
    return this.dashboardService.getData(
      tenantId,
      user.userId,
      user.role as Role,
      query,
    );
  }
}
