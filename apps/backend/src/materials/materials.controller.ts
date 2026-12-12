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
import { CreateMaterialDto } from './dto/create-material.dto';
import { PreviewMaterialSkuDto } from './dto/preview-material-sku.dto';
import { UpdateMaterialDto } from './dto/update-material.dto';
import { MaterialsService } from './materials.service';

@Controller('materials')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class MaterialsController {
  constructor(private readonly materialsService: MaterialsService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query('active') active?: string) {
    return this.materialsService.list(tenantId, active);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body(createValidationPipe())
    dto: CreateMaterialDto,
  ) {
    return this.materialsService.create(tenantId, dto);
  }

  @Post('sku-preview')
  previewSku(
    @TenantId() tenantId: string,
    @Body(createValidationPipe())
    dto: PreviewMaterialSkuDto,
  ) {
    return this.materialsService.previewSku(tenantId, dto);
  }

  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(createValidationPipe())
    dto: UpdateMaterialDto,
  ) {
    return this.materialsService.update(tenantId, id, dto);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.materialsService.softDelete(tenantId, id);
  }
}
