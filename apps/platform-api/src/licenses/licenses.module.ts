import { Module } from '@nestjs/common';
import {
  InstanceLicenseController,
  TenantLicenseController,
} from './licenses.controller';
import { LicensesService } from './licenses.service';

@Module({
  controllers: [InstanceLicenseController, TenantLicenseController],
  providers: [LicensesService],
})
export class LicensesModule {}
