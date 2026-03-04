import { Module } from '@nestjs/common';
import { InventorySkuService } from '../inventory/lib/inventory-sku.service';
import { MaterialsController } from './materials.controller';
import { MaterialsService } from './materials.service';

@Module({
  controllers: [MaterialsController],
  providers: [MaterialsService, InventorySkuService],
})
export class MaterialsModule {}
