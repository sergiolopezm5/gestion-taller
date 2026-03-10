import { Module } from '@nestjs/common';
import { ProcurementModule } from '../procurement/procurement.module';
import { PurchaseOrdersModule } from '../purchase-orders/purchase-orders.module';
import { PurchaseRequestsModule } from '../purchase-requests/purchase-requests.module';
import { SupplierInvoicesController } from './supplier-invoices.controller';
import { SupplierInvoicesService } from './supplier-invoices.service';

@Module({
  imports: [ProcurementModule, PurchaseOrdersModule, PurchaseRequestsModule],
  controllers: [SupplierInvoicesController],
  providers: [SupplierInvoicesService],
  exports: [SupplierInvoicesService],
})
export class SupplierInvoicesModule {}
