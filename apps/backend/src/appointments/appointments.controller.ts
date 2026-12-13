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
  CurrentUserDecorator,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { AppointmentsService } from './appointments.service';
import { ConvertAppointmentToWorkOrderDto } from './dto/convert-to-work-order.dto';
import {
  CreateAppointmentDto,
  SplitAppointmentJobsDto,
} from './dto/create-appointment.dto';
import { ListAppointmentsQueryDto } from './dto/list-appointments-query.dto';
import {
  UpdateAppointmentDto,
  UpdateAppointmentStatusDto,
} from './dto/update-appointment.dto';

const READ_ROLES: Role[] = [
  'ADMIN',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'MECHANIC',
];
const WRITE_ROLES: Role[] = ['ADMIN', 'RECEPTIONIST', 'ADMINISTRATION'];
const pipe = createValidationPipe();

@Controller('appointments')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get()
  @Roles(...READ_ROLES)
  list(
    @TenantId() tenantId: string,
    @Query(pipe) query: ListAppointmentsQueryDto,
  ) {
    return this.appointmentsService.list(tenantId, query);
  }

  @Get(':id')
  @Roles(...READ_ROLES)
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.appointmentsService.get(tenantId, id);
  }

  @Post()
  @Roles(...WRITE_ROLES)
  create(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(pipe) dto: CreateAppointmentDto,
  ) {
    return this.appointmentsService.create(tenantId, user.userId, dto);
  }

  @Patch(':id')
  @Roles(...WRITE_ROLES)
  update(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
    @Body(pipe) dto: UpdateAppointmentDto,
  ) {
    return this.appointmentsService.update(tenantId, id, dto, user.userId);
  }

  @Patch(':id/status')
  @Roles(...WRITE_ROLES)
  setStatus(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(pipe) dto: UpdateAppointmentStatusDto,
  ) {
    return this.appointmentsService.setStatus(tenantId, id, dto.status);
  }

  @Delete(':id')
  @Roles(...WRITE_ROLES)
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.appointmentsService.remove(tenantId, id);
  }

  /** Recibir el vehículo: crea la OT (o reabre la de continuación) y le pasa los slots. */
  @Post(':id/receive')
  @Roles(...WRITE_ROLES)
  receive(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
    @Body(pipe) dto: ConvertAppointmentToWorkOrderDto,
  ) {
    return this.appointmentsService.receiveVehicle(
      tenantId,
      id,
      dto,
      user.userId,
    );
  }

  /** "En otra visita": pasar unos trabajos a una cita nueva, sin fecha. */
  @Post(':id/split')
  @Roles(...WRITE_ROLES)
  split(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
    @Body(pipe) dto: SplitAppointmentJobsDto,
  ) {
    return this.appointmentsService.splitJobs(tenantId, id, dto, user.userId);
  }

  /** @deprecated Alias de POST /appointments/:id/receive. */
  @Post(':id/convert-to-work-order')
  @Roles(...WRITE_ROLES)
  convertToWorkOrder(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
    @Body(pipe) dto: ConvertAppointmentToWorkOrderDto,
  ) {
    return this.appointmentsService.receiveVehicle(
      tenantId,
      id,
      dto,
      user.userId,
    );
  }
}
