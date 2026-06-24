import { Module } from '@nestjs/common';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';
import { WorkOrderTimeMetricsService } from './work-order-time-metrics.service';
import { WorkOrderWorkflowController } from './workflow/work-order-workflow.controller';
import { WorkOrderWorkflowService } from './workflow/work-order-workflow.service';
import { ProcurementModule } from '../procurement/procurement.module';

@Module({
  imports: [ProcurementModule],
  controllers: [WorkOrdersController, WorkOrderWorkflowController],
  providers: [WorkOrdersService, WorkOrderWorkflowService, WorkOrderTimeMetricsService],
  exports: [WorkOrdersService, WorkOrderTimeMetricsService],
})
export class WorkOrdersModule {}
