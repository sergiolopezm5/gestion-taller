import { Module } from '@nestjs/common';
import { WorkOrderLaborsController } from './work-order-labors.controller';
import { WorkOrderServicesController } from './work-order-services.controller';
import { WorkOrderServicesService } from './work-order-services.service';
import { WorkOrdersModule } from '../work-orders/work-orders.module';

@Module({
  imports: [WorkOrdersModule],
  controllers: [WorkOrderServicesController, WorkOrderLaborsController],
  providers: [WorkOrderServicesService],
  exports: [WorkOrderServicesService],
})
export class WorkOrderServicesModule {}
