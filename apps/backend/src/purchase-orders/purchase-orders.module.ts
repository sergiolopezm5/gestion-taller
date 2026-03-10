import { Module } from '@nestjs/common';
import { ProcurementModule } from '../procurement/procurement.module';
import { PurchaseRequestsModule } from '../purchase-requests/purchase-requests.module';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersService } from './purchase-orders.service';

@Module({
  imports: [ProcurementModule, PurchaseRequestsModule],
  controllers: [PurchaseOrdersController],
  providers: [PurchaseOrdersService],
  exports: [PurchaseOrdersService],
})
export class PurchaseOrdersModule {}
