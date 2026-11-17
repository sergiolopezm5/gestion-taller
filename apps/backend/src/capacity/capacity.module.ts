import { Module } from '@nestjs/common';
import { BaysService } from './bays.service';
import { CapacityController } from './capacity.controller';
import { CapacityService } from './capacity.service';

@Module({
  controllers: [CapacityController],
  providers: [CapacityService, BaysService],
  exports: [CapacityService, BaysService],
})
export class CapacityModule {}
