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
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CreateSupplierReturnDto } from './dto/create-supplier-return.dto';
import { UpdateSupplierReturnDto } from './dto/update-supplier-return.dto';
import { SupplierReturnsService } from './supplier-returns.service';

@Controller('supplier-returns')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class SupplierReturnsController {
  constructor(private readonly supplierReturnsService: SupplierReturnsService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(@TenantId() tenantId: string) {
    return this.supplierReturnsService.list(tenantId);
  }

  @Get(':id')
  @Roles('ADMIN', 'MECHANIC')
  getOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.supplierReturnsService.getOne(tenantId, id);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateSupplierReturnDto,
  ) {
    return this.supplierReturnsService.create(tenantId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateSupplierReturnDto,
  ) {
    return this.supplierReturnsService.update(tenantId, id, dto);
  }

  @Post(':id/confirm')
  @Roles('ADMIN')
  confirm(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.supplierReturnsService.confirm(tenantId, id);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.supplierReturnsService.remove(tenantId, id);
  }
}
