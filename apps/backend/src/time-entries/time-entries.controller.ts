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
  StreamableFile,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import {
  CurrentUserDecorator,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { TimeEntriesService } from './time-entries.service';
import { StartOwnEntryDto } from './dto/start-own-entry.dto';
import { AdminCreateEntryDto } from './dto/admin-create-entry.dto';
import { UpdateEntryDto } from './dto/update-entry.dto';
import { TimeEntryHistoryQueryDto } from './dto/time-entry-history-query.dto';
import { TimeEntryHistoryPdfService } from './time-entry-history-pdf.service';

@Controller('time-entries')
@UseGuards(JwtAuthGuard, TenantGuard)
export class TimeEntriesController {
  constructor(
    private service: TimeEntriesService,
    private historyPdf: TimeEntryHistoryPdfService,
  ) {}

  @Get('history/report')
  async historyReport(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: TimeEntryHistoryQueryDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const history = await this.service.history(
      tenantId,
      user.userId,
      user.role as Role,
      query,
    );
    const pdf = await this.historyPdf.generate(tenantId, history, query);
    const date = query.date ?? 'diario';
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="fichajes-${date}.pdf"`,
    );
    return new StreamableFile(pdf);
  }

  @Get('history')
  history(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: TimeEntryHistoryQueryDto,
  ) {
    return this.service.history(
      tenantId,
      user.userId,
      user.role as Role,
      query,
    );
  }

  @Get()
  list(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Query('workOrderId') workOrderId?: string,
    @Query('workOrderServiceId') workOrderServiceId?: string,
    @Query('userId') userId?: string,
    @Query('active') active?: string,
  ) {
    return this.service.list(tenantId, user.userId, user.role as Role, {
      workOrderId,
      workOrderServiceId,
      userId,
      active,
    });
  }

  @Post('start')
  @UseGuards(RolesGuard)
  @Roles(Role.MECHANIC, Role.ADMIN, Role.SUPERADMIN)
  startOwn(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: StartOwnEntryDto,
  ) {
    return this.service.startOwn(
      tenantId,
      user.userId,
      dto,
      user.role as Role,
    );
  }

  @Patch(':id/stop')
  stop(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
  ) {
    return this.service.stopEntry(tenantId, id, user.userId, user.role as Role);
  }

  @Post('admin')
  @UseGuards(RolesGuard)
  @Roles(Role.RECEPTIONIST, Role.ADMINISTRATION, Role.ADMIN, Role.SUPERADMIN)
  adminCreate(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: AdminCreateEntryDto,
  ) {
    return this.service.adminCreate(tenantId, user.role as Role, dto);
  }

  @Patch(':id')
  adminUpdate(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateEntryDto,
  ) {
    return this.service.adminUpdate(tenantId, id, user.role as Role, dto);
  }

  @Delete(':id')
  adminDelete(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
  ) {
    return this.service.adminDelete(tenantId, id, user.role as Role);
  }
}
