import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CreateGoodsReceiptDto } from './dto/create-goods-receipt.dto';
import { GoodsReceiptsService } from './goods-receipts.service';

@Controller('goods-receipts')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class GoodsReceiptsController {
  constructor(private readonly goodsReceiptsService: GoodsReceiptsService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(@TenantId() tenantId: string) {
    return this.goodsReceiptsService.list(tenantId);
  }

  @Get(':id')
  @Roles('ADMIN', 'MECHANIC')
  getOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.goodsReceiptsService.getOne(tenantId, id);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateGoodsReceiptDto,
  ) {
    return this.goodsReceiptsService.create(tenantId, dto);
  }
}
