import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { TenantsModule } from './tenants/tenants.module';
import { PrismaModule } from './prisma/prisma.module';
import { MeModule } from './me/me.module';
import { CustomersModule } from './customers/customers.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { WorkOrdersModule } from './work-orders/work-orders.module';
import { TimeEntriesModule } from './time-entries/time-entries.module';
import { SettingsModule } from './settings/settings.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { MaterialsModule } from './materials/materials.module';
import { InventoryModule } from './inventory/inventory.module';
import { WorkOrderPartsModule } from './work-order-parts/work-order-parts.module';
import { WorkOrderServicesModule } from './work-order-services/work-order-services.module';
import { ScheduleModule } from './schedule/schedule.module';
import { AppointmentsModule } from './appointments/appointments.module';
import { ServiceTemplatesModule } from './service-templates/service-templates.module';
import { InspectionsModule } from './inspections/inspections.module';
import { PurchaseOrdersModule } from './purchase-orders/purchase-orders.module';
import { GoodsReceiptsModule } from './goods-receipts/goods-receipts.module';
import { SupplierInvoicesModule } from './supplier-invoices/supplier-invoices.module';
import { PurchaseRequestsModule } from './purchase-requests/purchase-requests.module';
import { SupplierReturnsModule } from './supplier-returns/supplier-returns.module';
import { SupplierRectificationInvoicesModule } from './supplier-rectification-invoices/supplier-rectification-invoices.module';
import { AdminModule } from './admin/admin.module';
import { DashboardModule } from './dashboard/dashboard.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    UsersModule,
    TenantsModule,
    MeModule,
    CustomersModule,
    VehiclesModule,
    WorkOrdersModule,
    TimeEntriesModule,
    SettingsModule,
    SuppliersModule,
    MaterialsModule,
    InventoryModule,
    WorkOrderPartsModule,
    WorkOrderServicesModule,
    ServiceTemplatesModule,
    InspectionsModule,
    ScheduleModule,
    AppointmentsModule,
    PurchaseOrdersModule,
    GoodsReceiptsModule,
    SupplierInvoicesModule,
    PurchaseRequestsModule,
    SupplierReturnsModule,
    SupplierRectificationInvoicesModule,
    DashboardModule,
    AdminModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
