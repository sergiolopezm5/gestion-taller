import { Module } from '@nestjs/common';
import { ScheduleService } from './schedule.service';

/** @deprecated Ver `src/capacity/`. No se registra en AppModule. */
@Module({
  providers: [ScheduleService],
  exports: [ScheduleService],
})
export class ScheduleModule {}
