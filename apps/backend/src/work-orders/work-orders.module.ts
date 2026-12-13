import { Module } from '@nestjs/common';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';
import { WorkOrderTimeMetricsService } from './work-order-time-metrics.service';
import { WorkOrderWorkflowController } from './workflow/work-order-workflow.controller';
import { WorkOrderWorkflowService } from './workflow/work-order-workflow.service';
import { ProcurementModule } from '../procurement/procurement.module';
import { WorkOrderStatusService } from './work-order-status.service';
import { ShelvesModule } from '../shelves/shelves.module';

@Module({
  imports: [ProcurementModule, ShelvesModule],
  controllers: [WorkOrdersController, WorkOrderWorkflowController],
  providers: [
    WorkOrdersService,
    WorkOrderWorkflowService,
    WorkOrderTimeMetricsService,
    WorkOrderStatusService,
  ],
  exports: [
    WorkOrdersService,
    WorkOrderTimeMetricsService,
    WorkOrderStatusService,
  ],
})
export class WorkOrdersModule {}
