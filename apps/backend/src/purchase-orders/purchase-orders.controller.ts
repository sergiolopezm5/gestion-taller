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
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';
import { PurchaseOrdersService } from './purchase-orders.service';

@Controller('purchase-orders')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class PurchaseOrdersController {
  constructor(private readonly purchaseOrdersService: PurchaseOrdersService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(@TenantId() tenantId: string) {
    return this.purchaseOrdersService.list(tenantId);
  }

  @Get(':id')
  @Roles('ADMIN', 'MECHANIC')
  getOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrdersService.getOne(tenantId, id);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreatePurchaseOrderDto,
  ) {
    return this.purchaseOrdersService.create(tenantId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdatePurchaseOrderDto,
  ) {
    return this.purchaseOrdersService.update(tenantId, id, dto);
  }

  @Post(':id/confirm')
  @Roles('ADMIN')
  confirm(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrdersService.confirm(tenantId, id);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrdersService.remove(tenantId, id);
  }
}
