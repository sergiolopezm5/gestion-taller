import { Module } from '@nestjs/common';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';
import { WorkOrderWorkflowController } from './workflow/work-order-workflow.controller';
import { WorkOrderWorkflowService } from './workflow/work-order-workflow.service';

@Module({
  controllers: [WorkOrdersController, WorkOrderWorkflowController],
  providers: [WorkOrdersService, WorkOrderWorkflowService],
  exports: [WorkOrdersService],
})
export class WorkOrdersModule {}
