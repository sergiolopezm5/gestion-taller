import { Module } from '@nestjs/common';
import { TimeEntriesController } from './time-entries.controller';
import { TimeEntriesService } from './time-entries.service';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { TimeEntryHistoryPdfService } from './time-entry-history-pdf.service';
import { WorkSlotsModule } from '../work-slots/work-slots.module';

@Module({
  imports: [WorkOrdersModule, WorkSlotsModule],
  controllers: [TimeEntriesController],
  providers: [TimeEntriesService, TimeEntryHistoryPdfService],
  exports: [TimeEntriesService],
})
export class TimeEntriesModule {}
