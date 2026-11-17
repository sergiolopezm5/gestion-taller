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
  ValidationPipe,
} from '@nestjs/common';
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
  AssignStagingSlotDto,
  CreateStagingSlotDto,
  StagingPickupNoteDto,
  UpdateStagingAssignmentDto,
  UpdateStagingSlotDto,
  UpdateWorkshopPlanDto,
  WorkshopBoardQueryDto,
} from './dto/workshop-board.dto';
import { WorkshopBoardService } from './workshop-board.service';

const READ_ROLES = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.ADMINISTRATION,
  Role.MECHANIC,
];
const MANAGER_ROLES = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.ADMINISTRATION,
];

@Controller('workshop-board')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles(...READ_ROLES)
export class WorkshopBoardController {
  constructor(private readonly service: WorkshopBoardService) {}

  @Get()
  getBoard(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: WorkshopBoardQueryDto,
  ) {
    return this.service.getBoard(tenantId, query.date);
  }

  @Get('backlog')
  getBacklog(@TenantId() tenantId: string) {
    return this.service.getBacklog(tenantId);
  }

  @Put('plan')
  @Roles(...MANAGER_ROLES)
  updatePlan(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkshopPlanDto,
  ) {
    return this.service.updatePlan(tenantId, dto);
  }

  @Post('labors/:laborId/start')
  startLabor(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('laborId') laborId: string,
  ) {
    return this.service.startLabor(tenantId, user, laborId);
  }

  @Post('labors/:laborId/stop')
  stopLabor(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('laborId') laborId: string,
  ) {
    return this.service.stopLabor(tenantId, user, laborId);
  }

  @Post('labors/:laborId/complete')
  completeLabor(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('laborId') laborId: string,
  ) {
    return this.service.completeLabor(tenantId, user, laborId);
  }

  @Post('labors/:laborId/reopen')
  @Roles(...MANAGER_ROLES)
  reopenLabor(@TenantId() tenantId: string, @Param('laborId') laborId: string) {
    return this.service.reopenLabor(tenantId, laborId);
  }

  @Get('staging-slots')
  listStagingSlots(@TenantId() tenantId: string) {
    return this.service.listStagingSlots(tenantId, false);
  }

  @Get('staging-slots/available')
  listAvailableStagingSlots(@TenantId() tenantId: string) {
    return this.service.listStagingSlots(tenantId, true);
  }

  @Post('staging-slots')
  @Roles(...MANAGER_ROLES)
  createStagingSlot(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateStagingSlotDto,
  ) {
    return this.service.createStagingSlot(tenantId, dto);
  }

  @Patch('staging-slots/:slotId')
  @Roles(...MANAGER_ROLES)
  updateStagingSlot(
    @TenantId() tenantId: string,
    @Param('slotId') slotId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateStagingSlotDto,
  ) {
    return this.service.updateStagingSlot(tenantId, slotId, dto);
  }

  @Delete('staging-slots/:slotId')
  @Roles(...MANAGER_ROLES)
  removeStagingSlot(
    @TenantId() tenantId: string,
    @Param('slotId') slotId: string,
  ) {
    return this.service.removeStagingSlot(tenantId, slotId);
  }

  @Post('work-orders/:workOrderId/staging')
  @Roles(...MANAGER_ROLES)
  assignStagingSlot(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: AssignStagingSlotDto,
  ) {
    return this.service.assignStagingSlot(tenantId, workOrderId, dto);
  }

  @Patch('work-orders/:workOrderId/staging')
  @Roles(...MANAGER_ROLES)
  updateStagingAssignment(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateStagingAssignmentDto,
  ) {
    return this.service.updateStagingAssignment(tenantId, workOrderId, dto);
  }

  @Delete('work-orders/:workOrderId/staging')
  @Roles(...MANAGER_ROLES)
  releaseStagingSlot(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
  ) {
    return this.service.releaseStagingSlot(tenantId, workOrderId);
  }

  @Post('work-orders/:workOrderId/staging/pickup-note')
  addPickupNote(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: StagingPickupNoteDto,
  ) {
    return this.service.addPickupNote(tenantId, user, workOrderId, dto);
  }
}
