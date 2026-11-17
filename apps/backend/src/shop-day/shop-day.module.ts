import { Module } from '@nestjs/common';
import { CapacityModule } from '../capacity/capacity.module';
import { ShopDayController } from './shop-day.controller';
import { ShopDayOrganizerService } from './organizer.service';
import { ShopDayService } from './shop-day.service';

@Module({
  imports: [CapacityModule],
  controllers: [ShopDayController],
  providers: [ShopDayService, ShopDayOrganizerService],
  exports: [ShopDayService],
})
export class ShopDayModule {}
