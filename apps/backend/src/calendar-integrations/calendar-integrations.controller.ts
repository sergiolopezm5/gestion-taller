import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { CurrentUser, CurrentUserDecorator } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CalendarImportService } from './calendar-import.service';
import { CalendarIntegrationsService } from './calendar-integrations.service';
import { CalendarImportApplyDto, CalendarImportPreviewDto } from './dto/calendar-import.dto';
import { ConnectIcloudDto } from './dto/connect-icloud.dto';
import { UpdateIntegrationCalendarDto } from './dto/update-integration-calendar.dto';

@Controller('calendar-integrations')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class CalendarIntegrationsController {
  constructor(
    private readonly service: CalendarIntegrationsService,
    private readonly importer: CalendarImportService,
  ) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.service.list(tenantId);
  }

  @Post('icloud')
  connectIcloud(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ConnectIcloudDto,
  ) {
    return this.service.connectIcloud(tenantId, dto);
  }

  @Patch('calendars/:id')
  updateCalendar(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateIntegrationCalendarDto,
  ) {
    return this.service.updateCalendar(tenantId, id, dto);
  }

  /** Lee el calendario (iCloud o .ics) y propone cómo importar cada evento. */
  @Post('import/preview')
  previewImport(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CalendarImportPreviewDto,
  ) {
    return this.importer.preview(tenantId, dto);
  }

  /** Crea citas y eventos a partir de la vista previa revisada (sin duplicar). */
  @Post('import/apply')
  applyImport(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CalendarImportApplyDto,
  ) {
    return this.importer.apply(tenantId, user.userId, dto);
  }

  /** Finaliza la migración: desconecta la cuenta y borra credenciales. */
  @Delete(':id')
  disconnect(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.disconnect(tenantId, id);
  }
}
