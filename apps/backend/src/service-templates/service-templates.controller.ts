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
import { CreateServiceTemplateDto } from './dto/create-service-template.dto';
import { CreateServiceTemplateLaborDto } from './dto/create-service-template-labor.dto';
import { CreateServiceTemplatePartDto } from './dto/create-service-template-part.dto';
import { ListServiceTemplatesQueryDto } from './dto/list-service-templates-query.dto';
import { UpdateServiceTemplateDto } from './dto/update-service-template.dto';
import { UpdateServiceTemplateLaborDto } from './dto/update-service-template-labor.dto';
import { UpdateServiceTemplatePartDto } from './dto/update-service-template-part.dto';
import { ServiceTemplatesService } from './service-templates.service';

@Controller('service-templates')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class ServiceTemplatesController {
  constructor(private readonly serviceTemplatesService: ServiceTemplatesService) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: ListServiceTemplatesQueryDto,
  ) {
    return this.serviceTemplatesService.list(tenantId, query.archived);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateServiceTemplateDto,
  ) {
    return this.serviceTemplatesService.create(tenantId, dto);
  }

  @Get(':id')
  getById(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.serviceTemplatesService.getById(tenantId, id);
  }

  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateServiceTemplateDto,
  ) {
    return this.serviceTemplatesService.update(tenantId, id, dto);
  }

  @Post(':id/duplicate')
  duplicate(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.serviceTemplatesService.duplicate(tenantId, id);
  }

  @Post(':id/archive')
  archive(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.serviceTemplatesService.archive(tenantId, id);
  }

  @Post(':id/unarchive')
  unarchive(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.serviceTemplatesService.unarchive(tenantId, id);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.serviceTemplatesService.remove(tenantId, id);
  }

  @Post(':id/labors')
  createLabor(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateServiceTemplateLaborDto,
  ) {
    return this.serviceTemplatesService.createLabor(tenantId, id, dto);
  }

  @Patch(':id/labors/:laborId')
  updateLabor(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Param('laborId') laborId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateServiceTemplateLaborDto,
  ) {
    return this.serviceTemplatesService.updateLabor(tenantId, id, laborId, dto);
  }

  @Delete(':id/labors/:laborId')
  removeLabor(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Param('laborId') laborId: string,
  ) {
    return this.serviceTemplatesService.removeLabor(tenantId, id, laborId);
  }

  @Post(':id/parts')
  createPart(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateServiceTemplatePartDto,
  ) {
    return this.serviceTemplatesService.createPart(tenantId, id, dto);
  }

  @Patch(':id/parts/:partId')
  updatePart(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Param('partId') partId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateServiceTemplatePartDto,
  ) {
    return this.serviceTemplatesService.updatePart(tenantId, id, partId, dto);
  }

  @Delete(':id/parts/:partId')
  removePart(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Param('partId') partId: string,
  ) {
    return this.serviceTemplatesService.removePart(tenantId, id, partId);
  }
}
