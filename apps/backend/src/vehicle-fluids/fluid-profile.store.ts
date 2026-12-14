import { Inject, Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  FLUIDS_NOW,
  FluidComponent,
  FluidProfileData,
  FluidProfileSource,
  SavedFluidProfile,
} from './lib/fluid-profile.types';
import { isRecord } from './lib/guards';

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
    const data: FluidProfileData = { v: 1, components: input.components };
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

  toSaved(row: {
    source: string;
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
      source: row.source as FluidProfileSource,
      sourceVehicleId: row.sourceVehicleId,
      vehicleLabel: row.vehicleLabel,
      fetchedAt: row.fetchedAt.toISOString(),
      components,
    };
  }
}
