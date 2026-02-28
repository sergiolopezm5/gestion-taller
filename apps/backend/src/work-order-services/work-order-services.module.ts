import { Module } from '@nestjs/common';
import { WorkOrderServicesController } from './work-order-services.controller';
import { WorkOrderServicesService } from './work-order-services.service';

@Module({
  controllers: [WorkOrderServicesController],
  providers: [WorkOrderServicesService],
})
export class WorkOrderServicesModule {}
