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
import { ConvertPurchaseRequestDto } from './dto/convert-purchase-request.dto';
import { CreatePurchaseRequestDto } from './dto/create-purchase-request.dto';
import { UpdatePurchaseRequestDto } from './dto/update-purchase-request.dto';
import { PurchaseRequestsService } from './purchase-requests.service';

@Controller('purchase-requests')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class PurchaseRequestsController {
  constructor(private readonly purchaseRequestsService: PurchaseRequestsService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(@TenantId() tenantId: string) {
    return this.purchaseRequestsService.list(tenantId);
  }

  @Get(':id')
  @Roles('ADMIN', 'MECHANIC')
  getOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseRequestsService.getOne(tenantId, id);
  }

  @Post()
  @Roles('ADMIN', 'MECHANIC')
  create(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreatePurchaseRequestDto,
  ) {
    return this.purchaseRequestsService.create(tenantId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN', 'MECHANIC')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdatePurchaseRequestDto,
  ) {
    return this.purchaseRequestsService.update(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.purchaseRequestsService.remove(tenantId, id);
  }

  @Post(':id/convert-to-purchase-order')
  @Roles('ADMIN')
  convertToPurchaseOrder(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ConvertPurchaseRequestDto,
  ) {
    return this.purchaseRequestsService.convertToPurchaseOrder(tenantId, id, dto);
  }
}
