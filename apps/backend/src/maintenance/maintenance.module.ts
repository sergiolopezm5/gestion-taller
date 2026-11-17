import { Module } from '@nestjs/common';
import { PurchaseRequestsModule } from '../purchase-requests/purchase-requests.module';
import { MaintenanceController } from './maintenance.controller';
import { MaintenanceService } from './maintenance.service';
import { ProcurementForceDeleteService } from './procurement-force-delete.service';

@Module({
  imports: [PurchaseRequestsModule],
  controllers: [MaintenanceController],
  providers: [MaintenanceService, ProcurementForceDeleteService],
})
export class MaintenanceModule {}
