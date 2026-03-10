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
import { CreateSupplierInvoiceDto } from './dto/create-supplier-invoice.dto';
import { LinkSupplierInvoiceReceiptsDto } from './dto/link-supplier-invoice-receipts.dto';
import { UpdateSupplierInvoiceDto } from './dto/update-supplier-invoice.dto';
import { SupplierInvoicesService } from './supplier-invoices.service';

@Controller('supplier-invoices')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class SupplierInvoicesController {
  constructor(private readonly supplierInvoicesService: SupplierInvoicesService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(@TenantId() tenantId: string) {
    return this.supplierInvoicesService.list(tenantId);
  }

  @Get(':id')
  @Roles('ADMIN', 'MECHANIC')
  getOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.supplierInvoicesService.getOne(tenantId, id);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateSupplierInvoiceDto,
  ) {
    return this.supplierInvoicesService.create(tenantId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateSupplierInvoiceDto,
  ) {
    return this.supplierInvoicesService.update(tenantId, id, dto);
  }

  @Post(':id/link-receipts')
  @Roles('ADMIN')
  linkReceipts(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: LinkSupplierInvoiceReceiptsDto,
  ) {
    return this.supplierInvoicesService.linkReceipts(tenantId, id, dto);
  }

  @Post(':id/reconcile')
  @Roles('ADMIN')
  reconcile(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.supplierInvoicesService.reconcile(tenantId, id);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.supplierInvoicesService.remove(tenantId, id);
  }
}
