import { Module } from '@nestjs/common';
import { FluidsLimiterService } from './fluids-limiter.service';
import { FLUIDS_PROVIDERS } from './lib/fluid-profile.types';
import { CastrolFluidsProvider } from './providers/castrol.provider';
import { TotalEnergiesFluidsProvider } from './providers/totalenergies.provider';
import { VariantCache } from './variant-cache';
import { VehicleFluidsController } from './vehicle-fluids.controller';
import { VehicleFluidsService } from './vehicle-fluids.service';

@Module({
  controllers: [VehicleFluidsController],
  providers: [
    VehicleFluidsService,
    FluidsLimiterService,
    VariantCache,
    CastrolFluidsProvider,
    TotalEnergiesFluidsProvider,
    {
      // Orden de preferencia: Castrol primero, TotalEnergies de respaldo.
      provide: FLUIDS_PROVIDERS,
      useFactory: (
        castrol: CastrolFluidsProvider,
        total: TotalEnergiesFluidsProvider,
      ) => [castrol, total],
      inject: [CastrolFluidsProvider, TotalEnergiesFluidsProvider],
    },
  ],
})
export class VehicleFluidsModule {}
