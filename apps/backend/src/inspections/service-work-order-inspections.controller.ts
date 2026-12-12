import {
  Body,
  Controller,
  Delete,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { ApplyInspectionTemplateDto } from './dto/apply-inspection-template.dto';
import { WorkOrderInspectionsService } from './work-order-inspections.service';

@Controller('work-orders/:workOrderId/services/:serviceId/inspections')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class ServiceWorkOrderInspectionsController {
  constructor(
    private readonly workOrderInspectionsService: WorkOrderInspectionsService,
  ) {}

  @Post('from-template')
  createFromTemplate(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Body(createValidationPipe())
    dto: ApplyInspectionTemplateDto,
  ) {
    return this.workOrderInspectionsService.applyTemplateToService(
      tenantId,
      workOrderId,
      serviceId,
      dto,
    );
  }

  @Delete(':inspectionId')
  unlink(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('serviceId') serviceId: string,
    @Param('inspectionId') inspectionId: string,
  ) {
    return this.workOrderInspectionsService.unlinkServiceInspection(
      tenantId,
      workOrderId,
      serviceId,
      inspectionId,
    );
  }
}
