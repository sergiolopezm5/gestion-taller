import { Module } from '@nestjs/common';
import { ScheduleModule } from '../schedule/schedule.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';

@Module({
  imports: [ScheduleModule, WorkOrdersModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService],
})
export class AppointmentsModule {}

