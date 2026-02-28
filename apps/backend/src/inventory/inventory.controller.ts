import {
  Body,
  Controller,
  Get,
  Param,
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
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { SearchInventoryDto } from './dto/search-inventory.dto';
import { InventoryService } from './inventory.service';

@Controller('inventory')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(@TenantId() tenantId: string) {
    return this.inventoryService.list(tenantId);
  }

  @Get('search')
  @Roles('ADMIN', 'MECHANIC')
  search(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    dto: SearchInventoryDto,
  ) {
    return this.inventoryService.search(tenantId, dto.q, dto.limit);
  }

  @Post(':materialId/adjust')
  @Roles('ADMIN')
  adjust(
    @TenantId() tenantId: string,
    @Param('materialId') materialId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: AdjustInventoryDto,
  ) {
    return this.inventoryService.adjust(tenantId, materialId, dto);
  }
}
