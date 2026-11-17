import { Module } from '@nestjs/common';
import { ProcurementModule } from '../procurement/procurement.module';
import { PurchaseOrdersModule } from '../purchase-orders/purchase-orders.module';
import { PurchaseRequestsModule } from '../purchase-requests/purchase-requests.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { GoodsReceiptsController } from './goods-receipts.controller';
import { GoodsReceiptsService } from './goods-receipts.service';

@Module({
  imports: [
    ProcurementModule,
    PurchaseOrdersModule,
    PurchaseRequestsModule,
    WorkOrdersModule,
  ],
  controllers: [GoodsReceiptsController],
  providers: [GoodsReceiptsService],
  exports: [GoodsReceiptsService],
})
export class GoodsReceiptsModule {}
