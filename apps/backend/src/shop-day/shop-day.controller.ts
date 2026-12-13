import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  CurrentUser,
  CurrentUserDecorator,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import {
  AutoPlanDto,
  SetJobDoneDto,
  ShopDayQueryDto,
} from './dto/shop-day.dto';
import { ShopDayOrganizerService } from './organizer.service';
import { ShopDayService } from './shop-day.service';

const READ_ROLES: Role[] = [
  'ADMIN',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'MECHANIC',
];
const PLANNER_ROLES: Role[] = ['ADMIN', 'RECEPTIONIST', 'ADMINISTRATION'];
const pipe = createValidationPipe();

@Controller('shop-day')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles(...READ_ROLES)
export class ShopDayController {
  constructor(
    private readonly service: ShopDayService,
    private readonly organizerService: ShopDayOrganizerService,
  ) {}

  /** Todo el día del taller: llegadas, en taller, plan por mecánico/elevador, KPIs. */
  @Get()
  getDay(@TenantId() tenantId: string, @Query(pipe) query: ShopDayQueryDto) {
    return this.service.getDay(tenantId, query.date, { anchor: query.anchor });
  }

  /** Organizador de Plan: coches del taller (con sus trabajos) y lo que está sin fecha. */
  @Get('organizer')
  @Roles(...PLANNER_ROLES)
  organizer(@TenantId() tenantId: string) {
    return this.organizerService.organizer(tenantId);
  }

  /** Organizar automáticamente (apply=false devuelve solo la propuesta). */
  @Post('auto-plan')
  @Roles(...PLANNER_ROLES)
  autoPlan(@TenantId() tenantId: string, @Body(pipe) dto: AutoPlanDto) {
    return this.service.autoPlan(tenantId, dto.date, {
      apply: dto.apply ?? false,
      includeBacklog: dto.includeBacklog ?? true,
    });
  }

  /** Marcar un trabajo de la OT como hecho / pendiente (también mecánicos). */
  @Patch('work-orders/:workOrderId/jobs/:serviceId')
  setJobDone(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Body(pipe) dto: SetJobDoneDto,
  ) {
    return this.service.setJobDone(
      tenantId,
      workOrderId,
      serviceId,
      dto.done,
      user,
    );
  }
}
