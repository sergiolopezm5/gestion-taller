import { Module } from '@nestjs/common';
import { ShopDayModule } from '../shop-day/shop-day.module';
import {
  DisplayScreensController,
  PublicDisplayController,
} from './display-screens.controller';
import { DisplayScreensService } from './display-screens.service';

@Module({
  imports: [ShopDayModule],
  controllers: [DisplayScreensController, PublicDisplayController],
  providers: [DisplayScreensService],
})
export class DisplayScreensModule {}
