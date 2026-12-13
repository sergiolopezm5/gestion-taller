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
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { BaysService } from './bays.service';
import { CapacityService } from './capacity.service';
import {
  CapacityDayPlanQueryDto,
  CapacityDaysQueryDto,
  CapacitySuggestQueryDto,
  CheckPlacementsDto,
  CreateBayDto,
  UpdateBayDto,
} from './dto/capacity.dto';

const READ_ROLES: Role[] = [
  'ADMIN',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'MECHANIC',
];
const pipe = createValidationPipe();

@Controller()
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles(...READ_ROLES)
export class CapacityController {
  constructor(
    private readonly capacity: CapacityService,
    private readonly bays: BaysService,
  ) {}

  /** Recursos de planificación: modo, horario, mecánicos y elevadores. */
  @Get('capacity/resources')
  resources(@TenantId() tenantId: string) {
    return this.capacity.getResources(tenantId);
  }

  /** Carga por día: horas disponibles frente a comprometidas. */
  @Get('capacity/days')
  days(@TenantId() tenantId: string, @Query(pipe) query: CapacityDaysQueryDto) {
    return this.capacity.getDays(tenantId, query.from, query.to);
  }

  /** Primeros huecos donde cabe un trabajo de la duración indicada. */
  @Get('capacity/suggestions')
  suggestions(
    @TenantId() tenantId: string,
    @Query(pipe) query: CapacitySuggestQueryDto,
  ) {
    return this.capacity.suggest(tenantId, {
      durationMinutes: query.durationMinutes,
      fromDate: query.fromDate,
      mechanicId: query.mechanicId,
      requiresBay: query.requiresBay,
      preference: query.preference,
      limit: query.limit,
      horizonDays: query.horizonDays,
      excludeSlotIds: query.excludeSlotIds?.split(',').filter(Boolean),
    });
  }

  /** Agenda de un día con sus huecos libres (y dónde cabe un trabajo de la duración pedida). */
  @Get('capacity/day-plan')
  dayPlan(
    @TenantId() tenantId: string,
    @Query(pipe) query: CapacityDayPlanQueryDto,
  ) {
    return this.capacity.getDayPlan(tenantId, {
      date: query.date,
      durationMinutes: query.durationMinutes,
      requiresBay: query.requiresBay,
      mechanicId: query.mechanicId,
      bayId: query.bayId,
      excludeSlotIds: query.excludeSlotIds?.split(',').filter(Boolean),
    });
  }

  /** Avisos de una colocación hecha a mano (solapes, fuera de horario…). Solo lectura. */
  @Post('capacity/check-placements')
  checkPlacements(
    @TenantId() tenantId: string,
    @Body(pipe) dto: CheckPlacementsDto,
  ) {
    return this.capacity.checkPlacements(
      tenantId,
      dto.items.map((item) => ({
        key: item.key,
        slotId: item.slotId ?? null,
        startAt: new Date(item.startAt),
        endAt: item.endAt ? new Date(item.endAt) : null,
        durationMinutes: item.durationMinutes ?? null,
        mechanicId: item.mechanicId ?? null,
        bayId: item.bayId ?? null,
        requiresBay: item.requiresBay ?? false,
        label: item.label ?? null,
      })),
      { excludeSlotIds: dto.excludeSlotIds },
    );
  }

  @Get('bays')
  listBays(@TenantId() tenantId: string) {
    return this.bays.list(tenantId);
  }

  @Post('bays')
  @Roles('ADMIN')
  createBay(@TenantId() tenantId: string, @Body(pipe) dto: CreateBayDto) {
    return this.bays.create(tenantId, dto);
  }

  @Patch('bays/:id')
  @Roles('ADMIN')
  updateBay(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(pipe) dto: UpdateBayDto,
  ) {
    return this.bays.update(tenantId, id, dto);
  }
}
