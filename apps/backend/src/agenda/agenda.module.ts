import { Module } from '@nestjs/common';
import { CapacityModule } from '../capacity/capacity.module';
import { WorkSlotsModule } from '../work-slots/work-slots.module';
import { AgendaController } from './agenda.controller';
import { AgendaService } from './agenda.service';

@Module({
  imports: [WorkSlotsModule, CapacityModule],
  controllers: [AgendaController],
  providers: [AgendaService],
  exports: [AgendaService],
})
export class AgendaModule {}
