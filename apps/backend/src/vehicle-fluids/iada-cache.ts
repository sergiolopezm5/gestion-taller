import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  FLUIDS_LIMITS,
  FLUIDS_NOW,
  IadaOption,
} from './lib/fluid-profile.types';

const MAX_CATALOG_ENTRIES = 500;
const MAX_TENANTS = 500;
const MAX_PER_TENANT = 2000;

/**
 * Catálogo público de IADA (marcas, modelos por marca, tipos por modelo) compartido por todos
 * los talleres durante 6 h. No lleva datos de ningún taller; sirve para ahorrar llamadas, no
 * para autorizar ids (eso lo hace `IadaTenantCache`). En memoria y acotado (D-100).
 */
@Injectable()
export class IadaCatalogCache {
  private readonly entries = new Map<
    string,
    { at: number; options: IadaOption[] }
  >();

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  private get(key: string): IadaOption[] | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (this.now() - entry.at > FLUIDS_LIMITS.IADA_CATALOG_TTL_MS) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.options;
  }

  private set(key: string, options: IadaOption[]): void {
    const now = this.now();
    if (this.entries.size >= MAX_CATALOG_ENTRIES) {
      for (const [k, e] of this.entries) {
        if (now - e.at > FLUIDS_LIMITS.IADA_CATALOG_TTL_MS)
          this.entries.delete(k);
      }
    }
    if (this.entries.size >= MAX_CATALOG_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.delete(key);
    this.entries.set(key, { at: now, options });
  }

  getMakes = () => this.get('makes');
  setMakes = (options: IadaOption[]) => this.set('makes', options);
  getModels = (makeId: string) => this.get(`models:${makeId}`);
  setModels = (makeId: string, options: IadaOption[]) =>
    this.set(`models:${makeId}`, options);
  getTypes = (modelId: string) => this.get(`types:${modelId}`);
  setTypes = (modelId: string, options: IadaOption[]) =>
    this.set(`types:${modelId}`, options);
}

export type IadaServedKind = 'model' | 'type';

export interface IadaServed {
  /** Etiqueta con la que se guardará el perfil (tipo) o con la que se componen los tipos (modelo). */
  label: string;
  /** Solo en modelos: marca de IADA a la que pertenecen. */
  makeLabel?: string;
}

/**
 * Ids de IADA (modelos y tipos) que se sirvieron a un taller en los últimos 15 min. Un
 * `modelId` o `typeId` del cliente solo vale si está aquí para SU taller: el catálogo es
 * público, pero ningún id del cliente llega a IADA sin haber salido antes de una respuesta a
 * ese mismo taller (D-418). La etiqueta sale de aquí, nunca del cliente. En memoria, con tope
 * por taller y en total para que uno no expulse a los demás.
 */
@Injectable()
export class IadaTenantCache {
  private readonly tenants = new Map<
    string,
    Map<string, { at: number; served: IadaServed }>
  >();

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  private key(kind: IadaServedKind, id: string) {
    return `${kind}:${id}`;
  }

  remember(
    tenantId: string,
    kind: IadaServedKind,
    id: string,
    served: IadaServed,
  ): void {
    const now = this.now();
    let own = this.tenants.get(tenantId);
    if (!own) {
      if (this.tenants.size >= MAX_TENANTS) this.sweep(now);
      if (this.tenants.size >= MAX_TENANTS) {
        const oldest = this.tenants.keys().next().value;
        if (oldest !== undefined) this.tenants.delete(oldest);
      }
      own = new Map();
      this.tenants.set(tenantId, own);
    }
    const key = this.key(kind, id);
    own.delete(key);
    own.set(key, { at: now, served });
    if (own.size > MAX_PER_TENANT) {
      const oldest = own.keys().next().value;
      if (oldest !== undefined) own.delete(oldest);
    }
  }

  find(
    tenantId: string,
    kind: IadaServedKind,
    id: string,
  ): IadaServed | undefined {
    const own = this.tenants.get(tenantId);
    const key = this.key(kind, id);
    const entry = own?.get(key);
    if (!own || !entry) return undefined;
    if (this.now() - entry.at > FLUIDS_LIMITS.VARIANT_TTL_MS) {
      own.delete(key);
      return undefined;
    }
    return entry.served;
  }

  private sweep(now: number) {
    for (const [tenantId, own] of this.tenants) {
      for (const [key, entry] of own) {
        if (now - entry.at > FLUIDS_LIMITS.VARIANT_TTL_MS) own.delete(key);
      }
      if (own.size === 0) this.tenants.delete(tenantId);
    }
  }
}
