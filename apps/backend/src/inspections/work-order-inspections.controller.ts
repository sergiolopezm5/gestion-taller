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
import {
  CurrentUser,
  CurrentUserDecorator,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { ApplyInspectionTemplateDto } from './dto/apply-inspection-template.dto';
import { UpdateWorkOrderInspectionDto } from './dto/update-work-order-inspection.dto';
import { UpdateWorkOrderInspectionItemDto } from './dto/update-work-order-inspection-item.dto';
import { WorkOrderInspectionsService } from './work-order-inspections.service';

@Controller('work-orders/:workOrderId/inspections')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class WorkOrderInspectionsController {
  constructor(
    private readonly workOrderInspectionsService: WorkOrderInspectionsService,
  ) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION')
  list(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
  ) {
    return this.workOrderInspectionsService.list(tenantId, workOrderId);
  }

  @Post('from-template')
  createFromTemplate(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ApplyInspectionTemplateDto,
  ) {
    return this.workOrderInspectionsService.applyTemplate(
      tenantId,
      workOrderId,
      dto,
    );
  }

  @Delete(':inspectionId')
  remove(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('inspectionId') inspectionId: string,
  ) {
    return this.workOrderInspectionsService.remove(
      tenantId,
      workOrderId,
      inspectionId,
    );
  }

  @Patch(':inspectionId')
  @Roles('ADMIN', 'MECHANIC')
  update(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('inspectionId') inspectionId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkOrderInspectionDto,
  ) {
    return this.workOrderInspectionsService.update(
      tenantId,
      workOrderId,
      inspectionId,
      dto,
    );
  }

  @Patch(':inspectionId/items/:itemId')
  @Roles('ADMIN', 'MECHANIC')
  updateItem(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('inspectionId') inspectionId: string,
    @Param('itemId') itemId: string,
    @CurrentUserDecorator() currentUser: CurrentUser,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkOrderInspectionItemDto,
  ) {
    return this.workOrderInspectionsService.updateItem(
      tenantId,
      workOrderId,
      inspectionId,
      itemId,
      dto,
      currentUser,
    );
  }

  @Post(':inspectionId/items/:itemId/reset')
  @Roles('ADMIN', 'MECHANIC')
  resetItem(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('inspectionId') inspectionId: string,
    @Param('itemId') itemId: string,
  ) {
    return this.workOrderInspectionsService.resetItem(
      tenantId,
      workOrderId,
      inspectionId,
      itemId,
    );
  }

  @Post(':inspectionId/complete')
  @Roles('ADMIN', 'MECHANIC')
  complete(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('inspectionId') inspectionId: string,
    @CurrentUserDecorator() currentUser: CurrentUser,
  ) {
    return this.workOrderInspectionsService.complete(
      tenantId,
      workOrderId,
      inspectionId,
      currentUser,
    );
  }

  @Post(':inspectionId/uncomplete')
  @Roles('ADMIN', 'MECHANIC')
  uncomplete(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('inspectionId') inspectionId: string,
  ) {
    return this.workOrderInspectionsService.uncomplete(
      tenantId,
      workOrderId,
      inspectionId,
    );
  }

  @Get(':inspectionId/summary')
  @Roles('ADMIN', 'MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION')
  getSummary(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('inspectionId') inspectionId: string,
  ) {
    return this.workOrderInspectionsService.getSummary(
      tenantId,
      workOrderId,
      inspectionId,
    );
  }
}
