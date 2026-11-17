import { Module } from '@nestjs/common';
import { CapacityModule } from '../capacity/capacity.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { WorkSlotsController } from './work-slots.controller';
import { WorkSlotsService } from './work-slots.service';

@Module({
  imports: [CapacityModule, WorkOrdersModule],
  controllers: [WorkSlotsController],
  providers: [WorkSlotsService],
  exports: [WorkSlotsService],
})
export class WorkSlotsModule {}
