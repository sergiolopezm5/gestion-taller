import { Module } from '@nestjs/common';
import { WorkOrderPartsController } from './work-order-parts.controller';
import { WorkOrderPartsService } from './work-order-parts.service';

@Module({
  controllers: [WorkOrderPartsController],
  providers: [WorkOrderPartsService],
})
export class WorkOrderPartsModule {}
