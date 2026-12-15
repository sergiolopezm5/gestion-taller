import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  FLUIDS_LIMITS,
  FLUIDS_NOW,
  IADA_CATEGORIES,
  IadaCategory,
  IadaOption,
} from './lib/fluid-profile.types';

const MAX_CATALOG_ENTRIES = 500;
const MAX_TENANTS = 500;
const MAX_PER_TENANT = 2000;

/**
 * Catálogo público de IADA (marcas, modelos por marca, tipos por modelo) compartido por todos
 * los talleres durante 6 h. No lleva datos de ningún taller; sirve para ahorrar llamadas, no
 * para autorizar ids (eso lo hace `IadaTenantCache`). La categoría va en todas las claves: los
 * ids son distintos en turismos y comerciales (D-454). En memoria y acotado (D-100).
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

  getMakes = (category: IadaCategory) => this.get(`makes:${category}`);
  setMakes = (category: IadaCategory, options: IadaOption[]) =>
    this.set(`makes:${category}`, options);
  getModels = (category: IadaCategory, makeId: string) =>
    this.get(`models:${category}:${makeId}`);
  setModels = (category: IadaCategory, makeId: string, options: IadaOption[]) =>
    this.set(`models:${category}:${makeId}`, options);
  getTypes = (category: IadaCategory, modelId: string) =>
    this.get(`types:${category}:${modelId}`);
  setTypes = (category: IadaCategory, modelId: string, options: IadaOption[]) =>
    this.set(`types:${category}:${modelId}`, options);
}

export type IadaServedKind = 'make' | 'model' | 'type';

export interface IadaServed {
  /** Etiqueta con la que se guardará el perfil (tipo) o con la que se componen los tipos (modelo). */
  label: string;
  /** Solo en modelos: marca de IADA a la que pertenecen. */
  makeLabel?: string;
}

/** Lo servido y la categoría en la que se sirvió (la heredan sus modelos y tipos). */
export interface IadaServedEntry extends IadaServed {
  category: IadaCategory;
}

/**
 * Ids de IADA (marcas, modelos y tipos) que se sirvieron a un taller en los últimos 15 min. Un
 * `makeId`, `modelId` o `typeId` del cliente solo vale si está aquí para SU taller: el catálogo
 * es público, pero ningún id del cliente llega a IADA sin haber salido antes de una respuesta a
 * ese mismo taller (D-418, D-454). La etiqueta y la categoría salen de aquí, nunca del cliente;
 * la categoría va en la clave. En memoria, con tope por taller y en total para que uno no
 * expulse a los demás.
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

  private key(category: IadaCategory, kind: IadaServedKind, id: string) {
    return `${category}:${kind}:${id}`;
  }

  remember(
    tenantId: string,
    category: IadaCategory,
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
    const key = this.key(category, kind, id);
    own.delete(key);
    own.set(key, { at: now, served });
    if (own.size > MAX_PER_TENANT) {
      const oldest = own.keys().next().value;
      if (oldest !== undefined) own.delete(oldest);
    }
  }

  /** Busca el id en las categorías, en orden (turismos primero), y dice en cuál se sirvió. */
  find(
    tenantId: string,
    kind: IadaServedKind,
    id: string,
  ): IadaServedEntry | undefined {
    const own = this.tenants.get(tenantId);
    if (!own) return undefined;
    for (const category of IADA_CATEGORIES) {
      const key = this.key(category, kind, id);
      const entry = own.get(key);
      if (!entry) continue;
      if (this.now() - entry.at > FLUIDS_LIMITS.VARIANT_TTL_MS) {
        own.delete(key);
        continue;
      }
      return { ...entry.served, category };
    }
    return undefined;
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
