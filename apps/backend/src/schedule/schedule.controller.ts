import {
  Body,
  Controller,
  Get,
  Put,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { BulkUpsertSlotsDto } from './dto/bulk-upsert-slots.dto';
import { GetAvailabilityQueryDto } from './dto/get-availability-query.dto';
import { GetScheduleResourcesQueryDto } from './dto/get-schedule-resources-query.dto';
import { GetSlotsQueryDto } from './dto/get-slots-query.dto';
import { ScheduleService } from './schedule.service';

@Controller('schedule')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class ScheduleController {
  constructor(private readonly scheduleService: ScheduleService) {}

  @Get('resources')
  getResources(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: GetScheduleResourcesQueryDto,
  ) {
    return this.scheduleService.getResources(tenantId, query.type);
  }

  @Put('slots/bulk')
  bulkUpsertSlots(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: BulkUpsertSlotsDto,
  ) {
    return this.scheduleService.bulkUpsertSlots(tenantId, dto);
  }

  @Get('slots')
  listSlots(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: GetSlotsQueryDto,
  ) {
    return this.scheduleService.listSlots(tenantId, query);
  }

  @Get('availability')
  getAvailability(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: GetAvailabilityQueryDto,
  ) {
    return this.scheduleService.getAvailability(tenantId, query);
  }
}

