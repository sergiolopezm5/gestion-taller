import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { FluidSource, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FluidsLimiterService } from './fluids-limiter.service';
import {
  FLUIDS_NOW,
  FLUIDS_PROVIDERS,
  FluidComponent,
  FluidProfileData,
  FluidSourceName,
  FluidsProvider,
  FluidsSourceError,
  FluidVariant,
  SavedFluidProfile,
} from './lib/fluid-profile.types';
import { isRecord } from './lib/guards';
import { isSpanishPlate, normalizeFluidPlate } from './lib/plate';
import { VariantCache } from './variant-cache';

export type LookupResult =
  | { status: 'OK'; source: FluidSourceName; variants: FluidVariant[] }
  | { status: 'NOT_FOUND'; tried: FluidSourceName[] }
  | { status: 'UNAVAILABLE'; tried: FluidSourceName[] }
  | { status: 'DISABLED' };

export type SelectResult =
  | { status: 'OK'; profile: SavedFluidProfile }
  | { status: 'UNAVAILABLE' }
  | { status: 'DISABLED' };

export interface FluidsActor {
  userId: string;
}

@Injectable()
export class VehicleFluidsService {
  private readonly logger = new Logger(VehicleFluidsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly limiter: FluidsLimiterService,
    private readonly cache: VariantCache,
    @Inject(FLUIDS_PROVIDERS) private readonly providers: FluidsProvider[],
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  /** Plan (`Allowed`) y taller (`Enabled`): los dos deben estar activos. */
  private async isEnabled(tenantId: string): Promise<boolean> {
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: { fluidsLookupAllowed: true, fluidsLookupEnabled: true },
    });
    return !!settings?.fluidsLookupAllowed && !!settings?.fluidsLookupEnabled;
  }

  private requirePlate(raw: string): string {
    const plate = normalizeFluidPlate(raw);
    if (!isSpanishPlate(plate))
      throw new BadRequestException('Matrícula no válida');
    return plate;
  }

  /** Perfiles guardados de la matrícula; se sirven aunque los interruptores estén apagados. */
  async list(
    tenantId: string,
    rawPlate: string,
  ): Promise<{ enabled: boolean; profiles: SavedFluidProfile[] }> {
    const plate = this.requirePlate(rawPlate);
    const [enabled, rows] = await Promise.all([
      this.isEnabled(tenantId),
      this.prisma.vehicleFluidProfile.findMany({
        where: { tenantId, plate },
        orderBy: { fetchedAt: 'desc' },
      }),
    ]);
    return { enabled, profiles: rows.map((row) => this.toSaved(row)) };
  }

  async lookup(
    tenantId: string,
    rawPlate: string,
    forced?: FluidSourceName,
  ): Promise<LookupResult> {
    if (!(await this.isEnabled(tenantId))) return { status: 'DISABLED' };
    const plate = this.requirePlate(rawPlate);
    this.limiter.acquire(tenantId);

    const order = this.providers.filter((p) => !forced || p.source === forced);
    const tried: FluidSourceName[] = [];
    let failed = false;
    for (const provider of order) {
      if (!provider.isConfigured()) {
        failed = true;
        continue;
      }
      tried.push(provider.source);
      try {
        const variants = await this.limiter.run(() =>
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

  async select(
    tenantId: string,
    actor: FluidsActor,
    rawPlate: string,
    source: FluidSourceName,
    sourceVehicleId: string,
  ): Promise<SelectResult> {
    if (!(await this.isEnabled(tenantId))) return { status: 'DISABLED' };
    const plate = this.requirePlate(rawPlate);
    this.limiter.acquire(tenantId);

    const variant = this.cache.find(tenantId, source, plate, sourceVehicleId);
    if (!variant) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'FLUIDS_VARIANT_NOT_VERIFIED',
        message:
          'La variante no está verificada o ha caducado. Vuelve a buscar el vehículo.',
      });
    }
    const provider = this.providers.find((p) => p.source === source);
    if (!provider?.isConfigured()) return { status: 'UNAVAILABLE' };

    let components: FluidComponent[];
    try {
      components = await this.limiter.run(() =>
        provider.getProfile(variant.sourceVehicleId),
      );
    } catch (error) {
      this.logFailure(source, error);
      return { status: 'UNAVAILABLE' };
    }
    // Una recomendación sin ningún dato aprovechable no se guarda.
    if (components.length === 0) return { status: 'UNAVAILABLE' };

    const fetchedAt = new Date(this.now());
    const data: FluidProfileData = { v: 1, components };
    const row = await this.prisma.vehicleFluidProfile.upsert({
      where: { tenantId_plate_source: { tenantId, plate, source } },
      create: {
        tenantId,
        plate,
        source,
        sourceVehicleId: variant.sourceVehicleId,
        vehicleLabel: variant.label,
        data: data as unknown as Prisma.InputJsonValue,
        fetchedAt,
        createdById: actor.userId,
      },
      update: {
        sourceVehicleId: variant.sourceVehicleId,
        vehicleLabel: variant.label,
        data: data as unknown as Prisma.InputJsonValue,
        fetchedAt,
      },
    });
    return { status: 'OK', profile: this.toSaved(row) };
  }

  private toSaved(row: {
    source: FluidSource;
    sourceVehicleId: string;
    vehicleLabel: string;
    fetchedAt: Date;
    data: Prisma.JsonValue;
  }): SavedFluidProfile {
    const components =
      isRecord(row.data) && Array.isArray(row.data.components)
        ? (row.data.components as unknown as FluidComponent[])
        : [];
    return {
      source: row.source as FluidSourceName,
      sourceVehicleId: row.sourceVehicleId,
      vehicleLabel: row.vehicleLabel,
      fetchedAt: row.fetchedAt.toISOString(),
      components,
    };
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
