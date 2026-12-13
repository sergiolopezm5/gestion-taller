import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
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
  CreateWorkSlotDto,
  SyncWorkSlotsDto,
  UnscheduleWorkSlotDto,
  UpdateWorkSlotDto,
  WorkSlotRangeQueryDto,
} from './dto/work-slots.dto';
import { WorkSlotsService } from './work-slots.service';

const READ_ROLES: Role[] = [
  'ADMIN',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'MECHANIC',
];
const PLANNER_ROLES: Role[] = ['ADMIN', 'RECEPTIONIST', 'ADMINISTRATION'];
const pipe = createValidationPipe();

@Controller()
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles(...READ_ROLES)
export class WorkSlotsController {
  constructor(private readonly service: WorkSlotsService) {}

  @Get('work-slots')
  list(
    @TenantId() tenantId: string,
    @Query(pipe) query: WorkSlotRangeQueryDto,
  ) {
    return this.service.listRange(tenantId, query.from, query.to);
  }

  /** Trabajo pendiente de colocar en la agenda. */
  @Get('work-slots/backlog')
  backlog(@TenantId() tenantId: string) {
    return this.service.listBacklog(tenantId);
  }

  @Get('work-orders/:workOrderId/slots')
  listForWorkOrder(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
  ) {
    return this.service.listForWorkOrder(tenantId, workOrderId);
  }

  /** "Editar visitas" de una OT: la lista completa de sus visitas. */
  @Put('work-orders/:workOrderId/slots')
  @Roles(...PLANNER_ROLES)
  syncForWorkOrder(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('workOrderId') workOrderId: string,
    @Body(pipe) dto: SyncWorkSlotsDto,
  ) {
    return this.service.syncWorkOrderSlots(
      tenantId,
      user.userId,
      workOrderId,
      dto.slots,
    );
  }

  @Post('work-slots')
  @Roles(...PLANNER_ROLES)
  create(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(pipe) dto: CreateWorkSlotDto,
  ) {
    return this.service.create(tenantId, user.userId, dto);
  }

  @Patch('work-slots/:id')
  @Roles(...PLANNER_ROLES)
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(pipe) dto: UpdateWorkSlotDto,
  ) {
    return this.service.update(tenantId, id, dto);
  }

  /** "Separar por trabajos": una visita por cada trabajo que cubre. */
  @Post('work-slots/:id/split')
  @Roles(...PLANNER_ROLES)
  split(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
  ) {
    return this.service.split(tenantId, user.userId, id);
  }

  @Post('work-slots/:id/auto-place')
  @Roles(...PLANNER_ROLES)
  autoPlace(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.autoPlace(tenantId, id);
  }

  @Post('work-slots/:id/unschedule')
  @Roles(...PLANNER_ROLES)
  unschedule(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(pipe) dto: UnscheduleWorkSlotDto,
  ) {
    return this.service.unschedule(tenantId, id, dto.waitingReason);
  }

  /** Empezar a trabajar (abre el cronómetro). Mecánicos: solo sus slots o los sin asignar. */
  @Post('work-slots/:id/start')
  start(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
  ) {
    return this.service.startSlot(tenantId, id, user);
  }

  @Post('work-slots/:id/pause')
  pause(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
  ) {
    return this.service.pauseSlot(tenantId, id, user);
  }

  @Post('work-slots/:id/complete')
  complete(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
  ) {
    return this.service.completeSlot(tenantId, id, user);
  }

  @Delete('work-slots/:id')
  @Roles(...PLANNER_ROLES)
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.remove(tenantId, id);
  }
}
