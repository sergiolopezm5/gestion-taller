import { Module } from '@nestjs/common';
import { InventorySettingsResolverService } from '../inventory/lib/inventory-settings-resolver.service';
import { WorkOrderPartsController } from './work-order-parts.controller';
import { WorkOrderPartsService } from './work-order-parts.service';

@Module({
  controllers: [WorkOrderPartsController],
  providers: [WorkOrderPartsService, InventorySettingsResolverService],
  exports: [WorkOrderPartsService],
})
export class WorkOrderPartsModule {}
