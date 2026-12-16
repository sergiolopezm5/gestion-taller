import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  FLUIDS_LIMITS,
  FLUIDS_NOW,
  FluidSourceName,
  FluidVariant,
} from './lib/fluid-profile.types';

const MAX_ENTRIES = 2000;

/**
 * Variantes que devolvió `lookup`, por `tenantId:source:plate`, durante 15 min. `select` solo
 * acepta un id que esté aquí: el cliente no puede pedir un vehículo que no salió de la búsqueda
 * de su taller para esa matrícula, y la etiqueta sale de aquí, no del cliente. En memoria.
 */
@Injectable()
export class VariantCache {
  private readonly entries = new Map<
    string,
    { at: number; variants: FluidVariant[]; reused: boolean }
  >();

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  private key(tenantId: string, source: FluidSourceName, plate: string) {
    return `${tenantId}:${source}:${plate}`;
  }

  remember(
    tenantId: string,
    source: FluidSourceName,
    plate: string,
    variants: FluidVariant[],
    options: { reused?: boolean } = {},
  ): void {
    const now = this.now();
    if (this.entries.size >= MAX_ENTRIES) this.sweep(now);
    if (this.entries.size >= MAX_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    const key = this.key(tenantId, source, plate);
    this.entries.delete(key);
    this.entries.set(key, {
      at: now,
      variants,
      reused: options.reused === true,
    });
  }

  find(
    tenantId: string,
    source: FluidSourceName,
    plate: string,
    sourceVehicleId: string,
  ): FluidVariant | undefined {
    const key = this.key(tenantId, source, plate);
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (this.now() - entry.at > FLUIDS_LIMITS.VARIANT_TTL_MS) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.variants.find((v) => v.sourceVehicleId === sourceVehicleId);
  }

  /** `true` si las variantes salieron de un perfil ya guardado, no de la búsqueda de la fuente. */
  isReused(
    tenantId: string,
    source: FluidSourceName,
    plate: string,
    sourceVehicleId: string,
  ): boolean {
    const entry = this.entries.get(this.key(tenantId, source, plate));
    return (
      !!entry &&
      entry.reused &&
      this.find(tenantId, source, plate, sourceVehicleId) !== undefined
    );
  }

  private sweep(now: number) {
    for (const [key, entry] of this.entries) {
      if (now - entry.at > FLUIDS_LIMITS.VARIANT_TTL_MS)
        this.entries.delete(key);
    }
  }
}
