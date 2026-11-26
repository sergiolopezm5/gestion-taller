import { Module } from '@nestjs/common';
import { ManagedTenantsController } from './managed-tenants.controller';
import { ManagedTenantsService } from './managed-tenants.service';

@Module({
  controllers: [ManagedTenantsController],
  providers: [ManagedTenantsService],
})
export class ManagedTenantsModule {}
