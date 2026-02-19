import { Module } from '@nestjs/common';
import { WorkTasksController } from './work-tasks.controller';
import { WorkTasksService } from './work-tasks.service';

@Module({
  controllers: [WorkTasksController],
  providers: [WorkTasksService]
})
export class WorkTasksModule {}
