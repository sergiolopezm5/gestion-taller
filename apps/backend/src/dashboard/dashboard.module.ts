import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { CapacityModule } from '../capacity/capacity.module';
import { PrismaModule } from '../prisma/prisma.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [PrismaModule, InventoryModule, CapacityModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
