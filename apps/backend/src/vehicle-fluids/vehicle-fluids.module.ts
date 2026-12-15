import { Module } from '@nestjs/common';
import { FluidImageService } from './fluid-image.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import { FLUIDS_PROVIDERS } from './lib/fluid-profile.types';
import { CastrolFluidsProvider } from './providers/castrol.provider';
import { IadaFluidsProvider } from './providers/iada.provider';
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
    FluidProfileStore,
    FluidImageService,
    IadaService,
    IadaCatalogCache,
    IadaTenantCache,
    IadaFluidsProvider,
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
