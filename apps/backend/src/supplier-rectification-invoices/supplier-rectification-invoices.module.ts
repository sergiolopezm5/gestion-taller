import { Module } from '@nestjs/common';
import { ProcurementModule } from '../procurement/procurement.module';
import { SupplierRectificationInvoicesController } from './supplier-rectification-invoices.controller';
import { SupplierRectificationInvoicesService } from './supplier-rectification-invoices.service';

@Module({
  imports: [ProcurementModule],
  controllers: [SupplierRectificationInvoicesController],
  providers: [SupplierRectificationInvoicesService],
  exports: [SupplierRectificationInvoicesService],
})
export class SupplierRectificationInvoicesModule {}
