import { Module } from '@nestjs/common';
import { CapacityModule } from '../capacity/capacity.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { WorkSlotsModule } from '../work-slots/work-slots.module';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';

@Module({
  imports: [WorkOrdersModule, WorkSlotsModule, CapacityModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
