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
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { WorkOrdersService } from './work-orders.service';
import { CreateWorkOrderDto } from './dto/create-work-order.dto';
import { UpdateWorkOrderStatusDto } from './dto/update-status.dto';
import { WorkOrderStatus } from '@prisma/client';

@Controller('work-orders')
@UseGuards(JwtAuthGuard, TenantGuard)
export class WorkOrdersController {
  constructor(private service: WorkOrdersService) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query('status') status?: WorkOrderStatus,
  ) {
    return this.service.list(tenantId, status);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.getById(tenantId, id);
  }

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateWorkOrderDto) {
    return this.service.create(tenantId, dto);
  }

  @Patch(':id/status')
  updateStatus(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateWorkOrderStatusDto,
  ) {
    return this.service.updateStatus(tenantId, id, dto.status);
  }
}
