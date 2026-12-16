import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaService } from './iada.service';
import {
  FLUIDS_PROVIDERS,
  FluidComponent,
  FluidProviderStatus,
  FluidSourceName,
  FluidsProvider,
  FluidsSourceError,
  FluidVariant,
  IadaCross,
  SavedFluidProfile,
} from './lib/fluid-profile.types';
import { fluidSourceDef, FLUID_SOURCE_DEFS } from './lib/fluid-sources';
import { requireFluidPlate } from './lib/plate';
import { VariantCache } from './variant-cache';

export type LookupResult =
  | { status: 'OK'; source: FluidSourceName; variants: FluidVariant[] }
  | { status: 'NOT_FOUND'; tried: FluidSourceName[] }
  | { status: 'UNAVAILABLE'; tried: FluidSourceName[] }
  | { status: 'DISABLED' };

export type SelectResult =
  | { status: 'OK'; profile: SavedFluidProfile; iada: IadaCross }
  | { status: 'UNAVAILABLE' }
  | { status: 'DISABLED' };

export interface FluidsActor {
  userId: string;
}

@Injectable()
export class VehicleFluidsService {
  private readonly logger = new Logger(VehicleFluidsService.name);

  constructor(
    private readonly store: FluidProfileStore,
    private readonly limiter: FluidsLimiterService,
    private readonly cache: VariantCache,
    @Inject(FLUIDS_PROVIDERS) private readonly providers: FluidsProvider[],
    private readonly iada: IadaService,
  ) {}

  /**
   * Perfiles guardados de la matrícula; se sirven aunque los interruptores estén apagados. Con
   * `providers`, el front ofrece solo las fuentes que tienen sus variables `FLUIDS_*`.
   */
  async list(
    tenantId: string,
    rawPlate: string,
  ): Promise<{
    enabled: boolean;
    profiles: SavedFluidProfile[];
    providers: FluidProviderStatus[];
  }> {
    const plate = requireFluidPlate(rawPlate);
    const [enabled, profiles] = await Promise.all([
      this.store.isEnabled(tenantId),
      this.store.listByPlate(tenantId, plate),
    ]);
    return { enabled, profiles, providers: this.providerStatus() };
  }

  /** Orden del registro de fuentes (`FLUID_SOURCE_DEFS`) e IADA al final. Solo mira el entorno. */
  providerStatus(): FluidProviderStatus[] {
    const bySource = FLUID_SOURCE_DEFS.map(({ source }) => ({
      source,
      configured: !!this.providers
        .find((p) => p.source === source)
        ?.isConfigured(),
    }));
    return [
      ...bySource,
      { source: 'IADA', configured: this.iada.isConfigured() },
    ];
  }

  async lookup(
    tenantId: string,
    rawPlate: string,
    forced?: FluidSourceName,
  ): Promise<LookupResult> {
    if (!(await this.store.isEnabled(tenantId))) return { status: 'DISABLED' };
    const plate = requireFluidPlate(rawPlate);

    if (forced) {
      const reused = await this.reuseVehicle(tenantId, plate, forced);
      if (reused) return reused;
      const provider = this.providers.find((p) => p.source === forced);
      // La fuente está en enfriamiento, o el taller agotó su cupo diario de búsquedas: sin
      // gastar el cupo horario ni un hueco.
      const dailyMax = fluidSourceDef(forced).plateSearchesPerTenantDay;
      if (
        provider?.isConfigured() &&
        (provider.plateSearchBlocked?.() ||
          (dailyMax !== undefined &&
            !this.limiter.peekPlateSearch(tenantId, forced, dailyMax)))
      )
        return { status: 'UNAVAILABLE', tried: [forced] };
    }
    this.limiter.acquire(tenantId);

    // Sin `source`, solo las fuentes de la cascada; las demás se consultan a petición.
    const order = this.providers.filter((p) =>
      forced ? p.source === forced : fluidSourceDef(p.source).cascade,
    );
    const tried: FluidSourceName[] = [];
    let failed = false;
    for (const provider of order) {
      if (!provider.isConfigured()) {
        failed = true;
        continue;
      }
      const dailyMax = fluidSourceDef(
        provider.source,
      ).plateSearchesPerTenantDay;
      if (
        provider.plateSearchBlocked?.() ||
        (dailyMax !== undefined &&
          !this.limiter.takePlateSearch(tenantId, provider.source, dailyMax))
      ) {
        failed = true;
        continue;
      }
      tried.push(provider.source);
      try {
        const variants = await this.limiter.run(tenantId, () =>
          provider.searchByPlate(plate),
        );
        if (variants.length > 0) {
          this.cache.remember(tenantId, provider.source, plate, variants);
          return { status: 'OK', source: provider.source, variants };
        }
      } catch (error) {
        failed = true;
        this.logFailure(provider.source, error);
      }
    }
    return { status: failed ? 'UNAVAILABLE' : 'NOT_FOUND', tried };
  }

  /**
   * Fuentes con `reuseVehicleIdFrom`: si el taller ya guardó esa matrícula en una de ellas, su
   * vehículo es la única variante y no se busca por matrícula (ni red ni cupo de operaciones).
   */
  private async reuseVehicle(
    tenantId: string,
    plate: string,
    source: FluidSourceName,
  ): Promise<LookupResult | null> {
    const { reuseVehicleIdFrom } = fluidSourceDef(source);
    if (reuseVehicleIdFrom.length === 0) return null;
    if (!this.providers.find((p) => p.source === source)?.isConfigured())
      return null;
    const found = await this.store.findReusableVehicle(
      tenantId,
      plate,
      reuseVehicleIdFrom,
    );
    if (!found) return null;
    const variant: FluidVariant = {
      sourceVehicleId: found.sourceVehicleId,
      make: '',
      model: '',
      type: found.vehicleLabel,
      label: found.vehicleLabel,
    };
    this.cache.remember(tenantId, source, plate, [variant], { reused: true });
    return { status: 'OK', source, variants: [variant] };
  }

  async select(
    tenantId: string,
    actor: FluidsActor,
    rawPlate: string,
    source: FluidSourceName,
    sourceVehicleId: string,
  ): Promise<SelectResult> {
    if (!(await this.store.isEnabled(tenantId))) return { status: 'DISABLED' };
    const plate = requireFluidPlate(rawPlate);

    const variant = this.cache.find(tenantId, source, plate, sourceVehicleId);
    if (!variant) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'FLUIDS_VARIANT_NOT_VERIFIED',
        message:
          'La variante no está verificada o ha caducado. Vuelve a buscar el vehículo.',
      });
    }
    this.limiter.acquire(tenantId);
    const provider = this.providers.find((p) => p.source === source);
    if (!provider?.isConfigured()) return { status: 'UNAVAILABLE' };

    let components: FluidComponent[];
    try {
      components = await this.limiter.run(tenantId, () =>
        provider.getProfile(variant.sourceVehicleId),
      );
    } catch (error) {
      this.logFailure(source, error);
      return { status: 'UNAVAILABLE' };
    }
    // Una recomendación sin ningún dato aprovechable no se guarda.
    if (components.length === 0) return { status: 'UNAVAILABLE' };

    const profile = await this.store.save({
      tenantId,
      userId: actor.userId,
      plate,
      source,
      sourceVehicleId: variant.sourceVehicleId,
      vehicleLabel: variant.label,
      components,
    });
    // Un vehículo reutilizado de otra fuente ya se cruzó con IADA al guardar aquella.
    // El perfil principal ya está guardado: el cruce con IADA no puede estropearlo.
    const iada: IadaCross = this.cache.isReused(
      tenantId,
      source,
      plate,
      sourceVehicleId,
    )
      ? { status: 'SKIPPED' }
      : await this.iada.crossFrom(tenantId, actor, plate, source, variant);
    return { status: 'OK', profile, iada };
  }

  /** Solo la fuente, el tipo y el estado HTTP: nunca la matrícula ni el cuerpo. */
  private logFailure(source: FluidSourceName, error: unknown) {
    const err =
      error instanceof FluidsSourceError
        ? error
        : new FluidsSourceError('BAD_RESPONSE');
    this.logger.warn(
      `Fluidos ${source} no disponible: ${err.kind}${err.status ? ` (estado ${err.status})` : ''}`,
    );
  }
}
