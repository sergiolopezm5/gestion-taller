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
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CreateWorkOrderPartDto } from './dto/create-work-order-part.dto';
import { ReorderWorkOrderPartsDto } from './dto/reorder-work-order-parts.dto';
import { UpdateWorkOrderPartDto } from './dto/update-work-order-part.dto';
import { WorkOrderPartsService } from './work-order-parts.service';

@Controller('work-orders/:workOrderId/parts')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class WorkOrderPartsController {
  constructor(private readonly workOrderPartsService: WorkOrderPartsService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION')
  list(@TenantId() tenantId: string, @Param('workOrderId') workOrderId: string) {
    return this.workOrderPartsService.listByWorkOrder(tenantId, workOrderId);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateWorkOrderPartDto,
  ) {
    return this.workOrderPartsService.create(tenantId, workOrderId, dto);
  }

  @Patch('reorder')
  reorder(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ReorderWorkOrderPartsDto,
  ) {
    return this.workOrderPartsService.reorder(tenantId, workOrderId, dto);
  }

  @Patch(':partId')
  update(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('partId') partId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkOrderPartDto,
  ) {
    return this.workOrderPartsService.update(tenantId, workOrderId, partId, dto);
  }

  @Delete(':partId')
  remove(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('partId') partId: string,
  ) {
    return this.workOrderPartsService.remove(tenantId, workOrderId, partId);
  }
}
