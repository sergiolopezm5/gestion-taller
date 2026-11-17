import { Module } from '@nestjs/common';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { WorkshopBoardController } from './workshop-board.controller';
import { WorkshopBoardService } from './workshop-board.service';

@Module({
  imports: [WorkOrdersModule],
  controllers: [WorkshopBoardController],
  providers: [WorkshopBoardService],
  exports: [WorkshopBoardService],
})
export class WorkshopBoardModule {}
