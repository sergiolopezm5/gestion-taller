import { Module } from '@nestjs/common';
import { InventorySettingsResolverService } from './lib/inventory-settings-resolver.service';
import { InventorySkuService } from './lib/inventory-sku.service';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

@Module({
  controllers: [InventoryController],
  providers: [
    InventoryService,
    InventorySettingsResolverService,
    InventorySkuService,
  ],
  exports: [InventoryService, InventorySettingsResolverService],
})
export class InventoryModule {}
