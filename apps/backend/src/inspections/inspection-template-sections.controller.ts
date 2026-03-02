import {
  Body,
  Controller,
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
import { CreateInspectionTemplateItemDto } from './dto/create-inspection-template-item.dto';
import { ReorderEntitiesDto } from './dto/reorder-entities.dto';
import { InspectionTemplatesService } from './inspection-templates.service';

@Controller('inspection-template-sections')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class InspectionTemplateSectionsController {
  constructor(
    private readonly inspectionTemplatesService: InspectionTemplatesService,
  ) {}

  @Post(':sectionId/items')
  createItem(
    @TenantId() tenantId: string,
    @Param('sectionId') sectionId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateInspectionTemplateItemDto,
  ) {
    return this.inspectionTemplatesService.createItem(tenantId, sectionId, dto);
  }

  @Post(':sectionId/items/reorder')
  reorderItems(
    @TenantId() tenantId: string,
    @Param('sectionId') sectionId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ReorderEntitiesDto,
  ) {
    return this.inspectionTemplatesService.reorderItems(
      tenantId,
      sectionId,
      dto.items,
    );
  }
}
