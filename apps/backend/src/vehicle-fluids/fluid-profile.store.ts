import { Inject, Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  FLUIDS_NOW,
  FluidComponent,
  FluidComponentView,
  FluidProduct,
  FluidProfileData,
  FluidProfileSource,
  SavedFluidProfile,
} from './lib/fluid-profile.types';
import { FLUID_IMAGE_KINDS } from './lib/fluid-kind';
import { readStoredComponents } from './lib/text';

/**
 * Lo que ve el cliente de un componente: ningún producto lleva `imageUrl`, y `imageAvailable` es
 * `true` solo en aceite de motor o refrigerante (`FLUID_IMAGE_KINDS`) con id y, salvo IADA (cuya
 * imagen sale de su página de producto), con `imageUrl` guardada.
 */
export function toComponentView(
  components: FluidComponent[],
  source: FluidProfileSource,
): FluidComponentView[] {
  return components.map((component) => ({
    ...component,
    products: component.products.map((product) => {
      // `byCondition` solo sirve para quitar repetidos en el servidor.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { imageUrl, byCondition, ...rest } = product;
      return {
        ...rest,
        imageAvailable:
          FLUID_IMAGE_KINDS.has(component.kind) &&
          !!product.productId &&
          (source === 'IADA' || !!imageUrl),
      };
    }),
  }));
}

export interface ProfileToSave {
  tenantId: string;
  userId: string;
  plate: string;
  source: FluidProfileSource;
  sourceVehicleId: string;
  vehicleLabel: string;
  components: FluidComponent[];
}

/** Acceso a `VehicleFluidProfile` y a los interruptores del taller; lo comparten los servicios. */
@Injectable()
export class FluidProfileStore {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  /** Plan (`Allowed`) y taller (`Enabled`): los dos deben estar activos. */
  async isEnabled(tenantId: string): Promise<boolean> {
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: { fluidsLookupAllowed: true, fluidsLookupEnabled: true },
    });
    return !!settings?.fluidsLookupAllowed && !!settings?.fluidsLookupEnabled;
  }

  async listByPlate(
    tenantId: string,
    plate: string,
  ): Promise<SavedFluidProfile[]> {
    const rows = await this.prisma.vehicleFluidProfile.findMany({
      where: { tenantId, plate },
      orderBy: { fetchedAt: 'desc' },
    });
    return rows.map((row) => this.toSaved(row));
  }

  /** Un perfil por (taller, matrícula, fuente): el nuevo sustituye al anterior. */
  async save(input: ProfileToSave): Promise<SavedFluidProfile> {
    const { tenantId, plate, source } = input;
    const fetchedAt = new Date(this.now());
    const data: FluidProfileData = { v: 2, components: input.components };
    const json = data as unknown as Prisma.InputJsonValue;
    const row = await this.prisma.vehicleFluidProfile.upsert({
      where: { tenantId_plate_source: { tenantId, plate, source } },
      create: {
        tenantId,
        plate,
        source,
        sourceVehicleId: input.sourceVehicleId,
        vehicleLabel: input.vehicleLabel,
        data: json,
        fetchedAt,
        createdById: input.userId,
      },
      update: {
        sourceVehicleId: input.sourceVehicleId,
        vehicleLabel: input.vehicleLabel,
        data: json,
        fetchedAt,
      },
    });
    return this.toSaved(row);
  }

  /** Lo guardado se normaliza al leer (cualquier versión de `data`, sin migración; D-453). */
  toSaved(row: {
    source: string;
    sourceVehicleId: string;
    vehicleLabel: string;
    fetchedAt: Date;
    data: Prisma.JsonValue;
  }): SavedFluidProfile {
    const source = row.source as FluidProfileSource;
    const components = toComponentView(readStoredComponents(row.data), source);
    return {
      source,
      sourceVehicleId: row.sourceVehicleId,
      vehicleLabel: row.vehicleLabel,
      fetchedAt: row.fetchedAt.toISOString(),
      components,
    };
  }

  /**
   * Vehículo ya identificado de la matrícula en otra fuente: el primer perfil del taller, en el
   * orden de `sources`. Sirve para no repetir la búsqueda por matrícula en un tercero (T-0088).
   */
  async findReusableVehicle(
    tenantId: string,
    plate: string,
    sources: readonly FluidProfileSource[],
  ): Promise<{ sourceVehicleId: string; vehicleLabel: string } | null> {
    if (sources.length === 0) return null;
    const rows = await this.prisma.vehicleFluidProfile.findMany({
      where: { tenantId, plate, source: { in: [...sources] } },
      select: { source: true, sourceVehicleId: true, vehicleLabel: true },
    });
    for (const source of sources) {
      const row = rows.find((r) => r.source === source);
      if (row)
        return {
          sourceVehicleId: row.sourceVehicleId,
          vehicleLabel: row.vehicleLabel,
        };
    }
    return null;
  }

  /**
   * El producto guardado (con su `imageUrl` interna) del perfil `(taller, matrícula, fuente)`, solo
   * si está en un componente con imagen (`FLUID_IMAGE_KINDS`). Es la autorización de la imagen: sin
   * perfil del taller no hay producto (SEC-58).
   */
  async findImageProduct(
    tenantId: string,
    plate: string,
    source: FluidProfileSource,
    productId: string,
  ): Promise<FluidProduct | null> {
    const row = await this.prisma.vehicleFluidProfile.findUnique({
      where: { tenantId_plate_source: { tenantId, plate, source } },
      select: { data: true },
    });
    if (!row) return null;
    for (const component of readStoredComponents(row.data)) {
      if (!FLUID_IMAGE_KINDS.has(component.kind)) continue;
      const product = component.products.find((p) => p.productId === productId);
      if (product) return product;
    }
    return null;
  }
}
