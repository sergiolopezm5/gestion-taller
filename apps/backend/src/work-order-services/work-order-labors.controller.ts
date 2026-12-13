import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CreateWorkOrderLaborDto } from './dto/create-work-order-labor.dto';
import { ReorderWorkOrderLaborsDto } from './dto/reorder-work-order-labors.dto';
import { UpdateWorkOrderLaborDto } from './dto/update-work-order-labor.dto';
import { WorkOrderServicesService } from './work-order-services.service';

@Controller('work-orders/:workOrderId/labors')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class WorkOrderLaborsController {
  constructor(
    private readonly workOrderServicesService: WorkOrderServicesService,
  ) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION')
  list(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
  ) {
    return this.workOrderServicesService.listWorkOrderLabors(
      tenantId,
      workOrderId,
    );
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(createValidationPipe())
    dto: CreateWorkOrderLaborDto,
  ) {
    return this.workOrderServicesService.createWorkOrderLabor(
      tenantId,
      workOrderId,
      dto,
    );
  }

  @Patch('reorder')
  reorder(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(createValidationPipe())
    dto: ReorderWorkOrderLaborsDto,
  ) {
    return this.workOrderServicesService.reorderWorkOrderLabors(
      tenantId,
      workOrderId,
      dto.serviceId ?? null,
      dto.orderedIds,
    );
  }

  @Patch(':laborId')
  update(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('laborId') laborId: string,
    @Body(createValidationPipe())
    dto: UpdateWorkOrderLaborDto,
  ) {
    return this.workOrderServicesService.updateWorkOrderLabor(
      tenantId,
      workOrderId,
      laborId,
      dto,
    );
  }

  @Delete(':laborId')
  remove(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('laborId') laborId: string,
  ) {
    return this.workOrderServicesService.deleteWorkOrderLabor(
      tenantId,
      workOrderId,
      laborId,
    );
  }
}
