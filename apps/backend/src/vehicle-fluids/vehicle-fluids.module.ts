import { Module, Type } from '@nestjs/common';
import { FluidImageService } from './fluid-image.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import { FLUIDS_PROVIDERS, FluidsProvider } from './lib/fluid-profile.types';
import { CastrolFluidsProvider } from './providers/castrol.provider';
import { EniFluidsProvider } from './providers/eni.provider';
import { IadaFluidsProvider } from './providers/iada.provider';
import { MotulFluidsProvider } from './providers/motul.provider';
import { ShellFluidsProvider } from './providers/shell.provider';
import { TotalEnergiesFluidsProvider } from './providers/totalenergies.provider';
import { VariantCache } from './variant-cache';
import { VehicleFluidsController } from './vehicle-fluids.controller';
import { VehicleFluidsService } from './vehicle-fluids.service';

/**
 * Proveedores por matrícula, en el orden de `FLUID_SOURCE_DEFS` (T-0088). Alta de una fuente: su
 * clase aquí y su entrada en `lib/fluid-sources.ts`.
 */
export const FLUIDS_PROVIDER_CLASSES: Type<FluidsProvider>[] = [
  CastrolFluidsProvider,
  TotalEnergiesFluidsProvider,
  MotulFluidsProvider,
  ShellFluidsProvider,
  EniFluidsProvider,
];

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
    ...FLUIDS_PROVIDER_CLASSES,
    {
      provide: FLUIDS_PROVIDERS,
      useFactory: (...providers: FluidsProvider[]) => providers,
      inject: FLUIDS_PROVIDER_CLASSES,
    },
  ],
})
export class VehicleFluidsModule {}
