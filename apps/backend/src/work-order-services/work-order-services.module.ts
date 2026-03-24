import { Module } from '@nestjs/common';
import { WorkOrderLaborsController } from './work-order-labors.controller';
import { WorkOrderServicesController } from './work-order-services.controller';
import { WorkOrderServicesService } from './work-order-services.service';

@Module({
  controllers: [WorkOrderServicesController, WorkOrderLaborsController],
  providers: [WorkOrderServicesService],
})
export class WorkOrderServicesModule {}
