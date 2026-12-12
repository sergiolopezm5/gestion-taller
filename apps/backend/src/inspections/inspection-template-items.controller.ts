import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { UpdateInspectionTemplateItemDto } from './dto/update-inspection-template-item.dto';
import { InspectionTemplatesService } from './inspection-templates.service';

@Controller('inspection-template-items')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class InspectionTemplateItemsController {
  constructor(
    private readonly inspectionTemplatesService: InspectionTemplatesService,
  ) {}

  @Patch(':itemId')
  updateItem(
    @TenantId() tenantId: string,
    @Param('itemId') itemId: string,
    @Body(createValidationPipe())
    dto: UpdateInspectionTemplateItemDto,
  ) {
    return this.inspectionTemplatesService.updateItem(tenantId, itemId, dto);
  }

  @Delete(':itemId')
  deleteItem(@TenantId() tenantId: string, @Param('itemId') itemId: string) {
    return this.inspectionTemplatesService.deleteItem(tenantId, itemId);
  }
}
