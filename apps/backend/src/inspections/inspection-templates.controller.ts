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
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CreateInspectionTemplateDto } from './dto/create-inspection-template.dto';
import { CreateInspectionTemplateItemDto } from './dto/create-inspection-template-item.dto';
import { CreateInspectionTemplateSectionDto } from './dto/create-inspection-template-section.dto';
import { ListInspectionTemplatesQueryDto } from './dto/list-inspection-templates-query.dto';
import { ReorderEntitiesDto } from './dto/reorder-entities.dto';
import { UpdateInspectionTemplateDto } from './dto/update-inspection-template.dto';
import { UpdateInspectionTemplateItemDto } from './dto/update-inspection-template-item.dto';
import { UpdateInspectionTemplateSectionDto } from './dto/update-inspection-template-section.dto';
import { InspectionTemplatesService } from './inspection-templates.service';

@Controller('inspection-templates')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class InspectionTemplatesController {
  constructor(
    private readonly inspectionTemplatesService: InspectionTemplatesService,
  ) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query(createValidationPipe())
    query: ListInspectionTemplatesQueryDto,
  ) {
    return this.inspectionTemplatesService.list(tenantId, query.archived);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body(createValidationPipe())
    dto: CreateInspectionTemplateDto,
  ) {
    return this.inspectionTemplatesService.create(tenantId, dto);
  }

  @Get(':id')
  getById(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.inspectionTemplatesService.getById(tenantId, id);
  }

  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(createValidationPipe())
    dto: UpdateInspectionTemplateDto,
  ) {
    return this.inspectionTemplatesService.update(tenantId, id, dto);
  }

  @Post(':id/archive')
  archive(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.inspectionTemplatesService.archive(tenantId, id);
  }

  @Post(':id/unarchive')
  unarchive(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.inspectionTemplatesService.unarchive(tenantId, id);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.inspectionTemplatesService.remove(tenantId, id);
  }

  @Post(':id/sections')
  createSection(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(createValidationPipe())
    dto: CreateInspectionTemplateSectionDto,
  ) {
    return this.inspectionTemplatesService.createSection(tenantId, id, dto);
  }

  @Patch(':id/sections/:sectionId')
  updateSection(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
    @Body(createValidationPipe())
    dto: UpdateInspectionTemplateSectionDto,
  ) {
    return this.inspectionTemplatesService.updateSection(
      tenantId,
      id,
      sectionId,
      dto,
    );
  }

  @Delete(':id/sections/:sectionId')
  deleteSection(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
  ) {
    return this.inspectionTemplatesService.deleteSection(
      tenantId,
      id,
      sectionId,
    );
  }

  @Post(':id/sections/reorder')
  reorderSections(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(createValidationPipe())
    dto: ReorderEntitiesDto,
  ) {
    return this.inspectionTemplatesService.reorderSections(
      tenantId,
      id,
      dto.items,
    );
  }
}
