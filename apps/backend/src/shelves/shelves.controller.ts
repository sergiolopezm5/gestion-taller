import {
  Body,
  Controller,
  Delete,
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
  AssignShelfDto,
  CreateShelfDto,
  ShelfPickupNoteDto,
  UpdateShelfAssignmentDto,
  UpdateShelfDto,
} from './dto/shelves.dto';
import { ShelvesService } from './shelves.service';

const READ_ROLES: Role[] = [
  'ADMIN',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'MECHANIC',
];
const MANAGER_ROLES: Role[] = ['ADMIN', 'RECEPTIONIST', 'ADMINISTRATION'];
const pipe = createValidationPipe();

@Controller()
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles(...READ_ROLES)
export class ShelvesController {
  constructor(private readonly service: ShelvesService) {}

  @Get('shelves')
  list(@TenantId() tenantId: string, @Query('available') available?: string) {
    return this.service.list(tenantId, available === 'true');
  }

  @Post('shelves')
  @Roles('ADMIN')
  create(@TenantId() tenantId: string, @Body(pipe) dto: CreateShelfDto) {
    return this.service.create(tenantId, dto);
  }

  @Patch('shelves/:id')
  @Roles('ADMIN')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(pipe) dto: UpdateShelfDto,
  ) {
    return this.service.update(tenantId, id, dto);
  }

  @Delete('shelves/:id')
  @Roles('ADMIN')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.remove(tenantId, id);
  }

  @Get('work-orders/:workOrderId/shelf')
  getAssignment(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
  ) {
    return this.service.getActiveAssignment(tenantId, workOrderId);
  }

  @Post('work-orders/:workOrderId/shelf')
  @Roles(...MANAGER_ROLES)
  assign(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(pipe) dto: AssignShelfDto,
  ) {
    return this.service.assign(tenantId, workOrderId, dto);
  }

  @Patch('work-orders/:workOrderId/shelf')
  @Roles(...MANAGER_ROLES)
  updateAssignment(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(pipe) dto: UpdateShelfAssignmentDto,
  ) {
    return this.service.updateAssignment(tenantId, workOrderId, dto);
  }

  @Delete('work-orders/:workOrderId/shelf')
  @Roles(...MANAGER_ROLES)
  release(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
  ) {
    return this.service.release(tenantId, workOrderId);
  }

  @Post('work-orders/:workOrderId/shelf/pickup-note')
  addPickupNote(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('workOrderId') workOrderId: string,
    @Body(pipe) dto: ShelfPickupNoteDto,
  ) {
    return this.service.addPickupNote(tenantId, user, workOrderId, dto);
  }
}
