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
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { AgendaService } from './agenda.service';
import { CreateAgendaEventDto } from './dto/create-agenda-event.dto';
import { ListAgendaEventsQueryDto } from './dto/list-agenda-events-query.dto';
import { UpdateAgendaEventDto } from './dto/update-agenda-event.dto';

@Controller('agenda/events')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class AgendaController {
  constructor(private readonly agendaService: AgendaService) {}

  @Get()
  @Roles('ADMIN', 'RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC')
  list(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: ListAgendaEventsQueryDto,
  ) {
    return this.agendaService.list(tenantId, query);
  }

  @Post()
  @Roles('ADMIN', 'RECEPTIONIST', 'ADMINISTRATION')
  create(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateAgendaEventDto,
  ) {
    return this.agendaService.create(tenantId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN', 'RECEPTIONIST', 'ADMINISTRATION')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateAgendaEventDto,
  ) {
    return this.agendaService.update(tenantId, id, dto);
  }

  @Patch(':id/metadata')
  @Roles('ADMIN', 'RECEPTIONIST', 'ADMINISTRATION')
  updateMetadata(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateAgendaEventDto,
  ) {
    return this.agendaService.updateMetadata(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles('ADMIN', 'RECEPTIONIST', 'ADMINISTRATION')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.agendaService.remove(tenantId, id);
  }
}
