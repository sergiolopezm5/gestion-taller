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
import { ApplyServiceTemplateDto } from './dto/apply-service-template.dto';
import { CreateWorkOrderServiceLaborDto } from './dto/create-work-order-service-labor.dto';
import { DeleteWorkOrderServiceQueryDto } from './dto/delete-work-order-service-query.dto';
import { CreateWorkOrderServiceDto } from './dto/create-work-order-service.dto';
import { UpdateWorkOrderServiceLaborDto } from './dto/update-work-order-service-labor.dto';
import { UpdateWorkOrderServiceDto } from './dto/update-work-order-service.dto';
import { ReorderWorkOrderServiceLaborsDto } from './dto/reorder-work-order-service-labors.dto';
import { ReorderWorkOrderServicesDto } from './dto/reorder-work-order-services.dto';
import { SaveServiceAsTemplateDto } from './dto/save-service-as-template.dto';
import { WorkOrderServicesService } from './work-order-services.service';

@Controller('work-orders/:workOrderId/services')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class WorkOrderServicesController {
  constructor(private readonly workOrderServicesService: WorkOrderServicesService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION')
  listServices(@TenantId() tenantId: string, @Param('workOrderId') workOrderId: string) {
    return this.workOrderServicesService.listServices(tenantId, workOrderId);
  }

  @Post()
  createService(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateWorkOrderServiceDto,
  ) {
    return this.workOrderServicesService.createService(tenantId, workOrderId, dto);
  }

  @Post('from-template')
  applyTemplate(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ApplyServiceTemplateDto,
  ) {
    return this.workOrderServicesService.applyTemplate(
      tenantId,
      workOrderId,
      dto,
    );
  }

  @Patch('reorder')
  reorderServices(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ReorderWorkOrderServicesDto,
  ) {
    return this.workOrderServicesService.reorderServices(
      tenantId,
      workOrderId,
      dto.orderedIds,
    );
  }

  @Patch(':serviceId')
  updateService(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkOrderServiceDto,
  ) {
    return this.workOrderServicesService.updateService(tenantId, workOrderId, serviceId, dto);
  }

  @Delete(':serviceId')
  deleteService(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DeleteWorkOrderServiceQueryDto,
  ) {
    return this.workOrderServicesService.deleteService(
      tenantId,
      workOrderId,
      serviceId,
      query.moveLinesTo,
    );
  }

  @Post(':serviceId/save-as-template')
  saveAsTemplate(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: SaveServiceAsTemplateDto,
  ) {
    return this.workOrderServicesService.saveAsTemplate(
      tenantId,
      workOrderId,
      serviceId,
      dto,
    );
  }

  @Get(':serviceId/labors')
  @Roles('ADMIN', 'MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION')
  listLabors(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
  ) {
    return this.workOrderServicesService.listLabors(tenantId, workOrderId, serviceId);
  }

  @Post(':serviceId/labors')
  createLabor(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateWorkOrderServiceLaborDto,
  ) {
    return this.workOrderServicesService.createLabor(tenantId, workOrderId, serviceId, dto);
  }

  @Patch(':serviceId/labors/reorder')
  reorderLabors(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ReorderWorkOrderServiceLaborsDto,
  ) {
    return this.workOrderServicesService.reorderLabors(
      tenantId,
      workOrderId,
      serviceId,
      dto.orderedIds,
    );
  }

  @Patch(':serviceId/labors/:laborId')
  updateLabor(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Param('laborId') laborId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkOrderServiceLaborDto,
  ) {
    return this.workOrderServicesService.updateLabor(
      tenantId,
      workOrderId,
      serviceId,
      laborId,
      dto,
    );
  }

  @Delete(':serviceId/labors/:laborId')
  deleteLabor(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Param('laborId') laborId: string,
  ) {
    return this.workOrderServicesService.deleteLabor(
      tenantId,
      workOrderId,
      serviceId,
      laborId,
    );
  }
}
