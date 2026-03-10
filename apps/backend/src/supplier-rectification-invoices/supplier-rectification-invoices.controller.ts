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
import { CreateSupplierRectificationInvoiceDto } from './dto/create-supplier-rectification-invoice.dto';
import { UpdateSupplierRectificationInvoiceDto } from './dto/update-supplier-rectification-invoice.dto';
import { SupplierRectificationInvoicesService } from './supplier-rectification-invoices.service';

@Controller('supplier-rectification-invoices')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class SupplierRectificationInvoicesController {
  constructor(
    private readonly supplierRectificationInvoicesService: SupplierRectificationInvoicesService,
  ) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(@TenantId() tenantId: string) {
    return this.supplierRectificationInvoicesService.list(tenantId);
  }

  @Get(':id')
  @Roles('ADMIN', 'MECHANIC')
  getOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.supplierRectificationInvoicesService.getOne(tenantId, id);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateSupplierRectificationInvoiceDto,
  ) {
    return this.supplierRectificationInvoicesService.create(tenantId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateSupplierRectificationInvoiceDto,
  ) {
    return this.supplierRectificationInvoicesService.update(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.supplierRectificationInvoicesService.remove(tenantId, id);
  }
}
