import {
  Body,
  Controller,
  Get,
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
import { ForceDeleteWorkOrderDto } from './dto/force-delete-work-order.dto';
import { PurgeDataDto } from './dto/purge-data.dto';
import { MaintenanceService } from './maintenance.service';

const pipe = createValidationPipe();

/** Borrados que saltan las protecciones normales: solo superadministrador. */
@Controller('maintenance')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('SUPERADMIN')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Get('summary')
  summary(@TenantId() tenantId: string) {
    return this.maintenance.summary(tenantId);
  }

  @Post('purge')
  purge(@TenantId() tenantId: string, @Body(pipe) dto: PurgeDataDto) {
    return this.maintenance.purge(tenantId, dto);
  }

  @Get('work-orders/:id/impact')
  workOrderImpact(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.maintenance.workOrderImpact(tenantId, id);
  }

  @Post('work-orders/:id/force-delete')
  forceDeleteWorkOrder(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(pipe) dto: ForceDeleteWorkOrderDto,
  ) {
    return this.maintenance.forceDeleteWorkOrder(tenantId, id, {
      deleteDocuments: dto.deleteDocuments,
    });
  }

  @Post('documents/:type/:id/force-delete')
  forceDeleteDocument(
    @TenantId() tenantId: string,
    @Param('type') type: string,
    @Param('id') id: string,
  ) {
    return this.maintenance.forceDeleteDocument(tenantId, type, id);
  }
}
