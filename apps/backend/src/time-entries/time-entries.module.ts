import { Module } from '@nestjs/common';
import { TimeEntriesController } from './time-entries.controller';
import { TimeEntriesService } from './time-entries.service';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { TimeEntryHistoryPdfService } from './time-entry-history-pdf.service';

@Module({
  imports: [WorkOrdersModule],
  controllers: [TimeEntriesController],
  providers: [TimeEntriesService, TimeEntryHistoryPdfService],
})
export class TimeEntriesModule {}
