import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import {
  FLUIDS_LIMITS,
  FluidProfileSource,
  FluidSourceName,
  FluidsSourceError,
  FluidVariant,
  IADA_CATEGORIES,
  IadaCandidate,
  IadaCategory,
  IadaCross,
  IadaOption,
  IadaPreselect,
  SavedFluidProfile,
} from './lib/fluid-profile.types';
import {
  buildPreselect,
  IadaTypeGroup,
  pickMake,
  pickModels,
  pickPreselectMake,
  pickType,
} from './lib/iada-match';
import { fluidSourceDef } from './lib/fluid-sources';
import { requireFluidPlate } from './lib/plate';
import { IadaFluidsProvider } from './providers/iada.provider';

export interface IadaActor {
  userId: string;
}

export interface IadaItem {
  id: string;
  label: string;
  yearFrom?: number;
  yearTo?: number;
}

export type IadaListResult =
  | { status: 'OK'; items: IadaItem[] }
  | { status: 'UNAVAILABLE' }
  | { status: 'DISABLED' };

export type IadaSelectResult =
  | { status: 'OK'; profile: SavedFluidProfile }
  | { status: 'UNAVAILABLE' }
  | { status: 'DISABLED' };

const IADA_SOURCE: FluidProfileSource = 'IADA';

/** Resultado del cruce en una categoría. */
interface CategoryCross {
  matched?: IadaCandidate;
  candidates: IadaCandidate[];
  preselect?: IadaPreselect;
}

function notVerified(): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    code: 'FLUIDS_IADA_NOT_VERIFIED',
    message:
      'La selección de IADA no está verificada o ha caducado. Vuelve a elegir el vehículo.',
  });
}

function toItem(option: IadaOption): IadaItem {
  return {
    id: option.id,
    label: option.label,
    ...(option.yearFrom !== undefined ? { yearFrom: option.yearFrom } : {}),
    ...(option.yearTo !== undefined ? { yearTo: option.yearTo } : {}),
  };
}

/**
 * Cuenta y límites de UNA operación contra IADA. La primera llamada a la red reserva 1 operación
 * del taller (salvo que ya viniera reservada, como el cruce dentro de `select`); lo servido desde
 * caché no gasta cupo. Pasado el presupuesto, o cancelada, no sale ninguna llamada más.
 */
class IadaOperation {
  cancelled = false;
  /** Guardando el perfil: el presupuesto ya no corta, para no responder UNAVAILABLE con él guardado. */
  committing = false;

  constructor(
    private readonly limiter: FluidsLimiterService,
    private readonly tenantId: string,
    private acquired: boolean,
    private readonly deadline?: number,
    private readonly clock: () => number = Date.now,
  ) {}

  private expired(): boolean {
    return this.cancelled || (!!this.deadline && this.clock() > this.deadline);
  }

  async call<T>(fn: () => Promise<T>): Promise<T> {
    if (this.expired()) throw new FluidsSourceError('TIMEOUT');
    if (!this.acquired) {
      this.limiter.acquire(this.tenantId);
      this.acquired = true;
    }
    // Se vuelve a mirar al salir de la cola: una llamada que esperaba turno no sale si el
    // presupuesto venció o se canceló mientras tanto.
    return this.limiter.run(this.tenantId, () => {
      if (this.expired()) throw new FluidsSourceError('TIMEOUT');
      return fn();
    });
  }
}

@Injectable()
export class IadaService {
  private readonly logger = new Logger(IadaService.name);

  constructor(
    private readonly store: FluidProfileStore,
    private readonly limiter: FluidsLimiterService,
    private readonly provider: IadaFluidsProvider,
    private readonly catalog: IadaCatalogCache,
    private readonly served: IadaTenantCache,
  ) {}

  /** `true` si hay URL de IADA por entorno (sin ella no se hace ninguna llamada). */
  isConfigured(): boolean {
    return this.provider.isConfigured();
  }

  // --- Catálogo (caché global por categoría, red solo si falla) ------------------------------

  private async makes(
    op: IadaOperation,
    category: IadaCategory,
  ): Promise<IadaOption[]> {
    const cached = this.catalog.getMakes(category);
    if (cached) return cached;
    const list = await op.call(() => this.provider.listMakes(category));
    this.catalog.setMakes(category, list);
    return list;
  }

  private async models(
    op: IadaOperation,
    category: IadaCategory,
    makeId: string,
  ): Promise<IadaOption[]> {
    const cached = this.catalog.getModels(category, makeId);
    if (cached) return cached;
    const list = await op.call(() => this.provider.listModels(makeId));
    this.catalog.setModels(category, makeId, list);
    return list;
  }

  private async types(
    op: IadaOperation,
    category: IadaCategory,
    modelId: string,
  ): Promise<IadaOption[]> {
    const cached = this.catalog.getTypes(category, modelId);
    if (cached) return cached;
    const list = await op.call(() => this.provider.listTypes(modelId));
    this.catalog.setTypes(category, modelId, list);
    return list;
  }

  // --- Cruce automático (dentro de `select`) ------------------------------------------------

  /**
   * Intenta localizar en IADA el vehículo que se acaba de guardar. Va dentro de la operación
   * `select` (ya reservada) y nunca falla: cualquier problema es `UNAVAILABLE` y el perfil
   * principal ya guardado no se toca.
   */
  async crossFrom(
    tenantId: string,
    actor: IadaActor,
    plate: string,
    source: FluidSourceName,
    variant: FluidVariant,
  ): Promise<IadaCross> {
    if (!this.provider.isConfigured()) return { status: 'UNAVAILABLE' };
    const op = new IadaOperation(
      this.limiter,
      tenantId,
      true,
      Date.now() + FLUIDS_LIMITS.IADA_CROSS_BUDGET_MS,
    );
    let timer: NodeJS.Timeout | undefined;
    const budget = new Promise<IadaCross>((resolve) => {
      timer = setTimeout(() => {
        if (op.committing) return;
        op.cancelled = true;
        resolve({ status: 'UNAVAILABLE' });
      }, FLUIDS_LIMITS.IADA_CROSS_BUDGET_MS);
      timer.unref?.();
    });
    try {
      return await Promise.race([
        this.cross(op, tenantId, actor, plate, source, variant).catch(
          (error: unknown): IadaCross => {
            this.logFailure(error);
            return { status: 'UNAVAILABLE' };
          },
        ),
        budget,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Castrol: turismos y, si no hay un tipo único, comerciales ligeros (D-451). Solo es `MATCHED`
   * si el tipo es único entre las dos categorías; si no, `AMBIGUOUS` con los candidatos de ambas
   * o `NONE`, cada uno con su `category`.
   */
  private async cross(
    op: IadaOperation,
    tenantId: string,
    actor: IadaActor,
    plate: string,
    source: FluidSourceName,
    variant: FluidVariant,
  ): Promise<IadaCross> {
    if (fluidSourceDef(source).iadaCross === 'PRESELECT') {
      return this.preselectFrom(op, tenantId, variant);
    }

    const results: CategoryCross[] = [];
    for (const category of IADA_CATEGORIES) {
      let result: CategoryCross;
      try {
        result = await this.crossCategory(op, tenantId, variant, category);
      } catch (error) {
        // Si la primera categoría ya dio algo, un fallo en la siguiente no lo tira.
        if (results.length === 0 || op.cancelled) throw error;
        this.logFailure(error);
        break;
      }
      const earlier = results.some((r) => r.candidates.length > 0);
      if (result.matched && !earlier)
        return this.saveMatch(op, tenantId, actor, plate, result.matched);
      results.push(result);
    }

    const candidates = results.flatMap((r) =>
      r.matched ? [r.matched, ...r.candidates] : r.candidates,
    );
    const preselect =
      results.find((r) => r.candidates.length > 0 || r.matched)?.preselect ??
      results.find((r) => r.preselect && r.preselect.models.length > 0)
        ?.preselect ??
      results.find((r) => r.preselect)?.preselect;
    for (const c of candidates)
      this.served.remember(tenantId, c.category, 'type', c.typeId, {
        label: c.label,
      });
    if (candidates.length > 0)
      return {
        status: 'AMBIGUOUS',
        candidates,
        ...(preselect ? { preselect } : {}),
      };
    return { status: 'NONE', ...(preselect ? { preselect } : {}) };
  }

  /** Cruce en una categoría; la marca y los modelos ya cargados dan la preselección sin más red. */
  private async crossCategory(
    op: IadaOperation,
    tenantId: string,
    variant: FluidVariant,
    category: IadaCategory,
  ): Promise<CategoryCross> {
    const make = pickMake(variant.make, await this.makes(op, category));
    if (!make) return { candidates: [] };
    const allModels = await this.models(op, category, make.id);
    const models = pickModels(variant.model, variant, allModels).slice(
      0,
      FLUIDS_LIMITS.IADA_MAX_MODELS,
    );
    const groups: IadaTypeGroup[] = [];
    for (const model of models) {
      groups.push({
        category,
        make,
        model,
        types: await this.types(op, category, model.id),
      });
    }
    const match = pickType(variant, groups);
    const preselect = buildPreselect(
      category,
      make,
      variant.model,
      variant,
      allModels,
    );
    this.rememberPreselect(tenantId, make, preselect);
    if (match.status === 'MATCHED')
      return { matched: match.candidate, candidates: [], preselect };
    return {
      candidates: match.status === 'AMBIGUOUS' ? match.candidates : [],
      preselect,
    };
  }

  private async saveMatch(
    op: IadaOperation,
    tenantId: string,
    actor: IadaActor,
    plate: string,
    candidate: IadaCandidate,
  ): Promise<IadaCross> {
    const { typeId, label } = candidate;
    const components = await op.call(() =>
      this.provider.getRecommendation(typeId),
    );
    if (op.cancelled) throw new FluidsSourceError('TIMEOUT');
    op.committing = true;
    const profile = await this.store.save({
      tenantId,
      userId: actor.userId,
      plate,
      source: IADA_SOURCE,
      sourceVehicleId: typeId,
      vehicleLabel: label,
      components,
    });
    return { status: 'MATCHED', profile };
  }

  /**
   * TotalEnergies no se cruza solo: se sugiere la marca y los modelos de su serie, en turismos
   * o, si la marca no está ahí, en comerciales ligeros.
   */
  private async preselectFrom(
    op: IadaOperation,
    tenantId: string,
    variant: FluidVariant,
  ): Promise<IadaCross> {
    for (const category of IADA_CATEGORIES) {
      const make = pickPreselectMake(
        variant.make,
        await this.makes(op, category),
      );
      if (!make) continue;
      const models = await this.models(op, category, make.id);
      const preselect: IadaPreselect = buildPreselect(
        category,
        make,
        variant.model,
        variant,
        models,
      );
      this.rememberPreselect(tenantId, make, preselect);
      return { status: 'NONE', preselect };
    }
    return { status: 'NONE' };
  }

  /** La marca y los modelos sugeridos quedan verificados para ese taller (`iada/models|types`). */
  private rememberPreselect(
    tenantId: string,
    make: IadaOption,
    preselect: IadaPreselect,
  ) {
    const { category } = preselect;
    this.served.remember(tenantId, category, 'make', make.id, {
      label: make.label,
    });
    for (const m of preselect.models)
      this.served.remember(tenantId, category, 'model', m.modelId, {
        label: m.label,
        makeLabel: make.label,
      });
  }

  // --- Selectores manuales ------------------------------------------------------------------

  /** Marcas de una categoría; quedan verificadas para el taller, con su categoría (D-454). */
  async listMakes(
    tenantId: string,
    category: IadaCategory = 'CARS',
  ): Promise<IadaListResult> {
    return this.manual(tenantId, async (op) => {
      const makes = await this.makes(op, category);
      for (const m of makes)
        this.served.remember(tenantId, category, 'make', m.id, {
          label: m.label,
        });
      return makes.map(toItem);
    });
  }

  /** La categoría es la de la marca servida: el cliente no la elige aquí. */
  async listModels(tenantId: string, makeId: string): Promise<IadaListResult> {
    return this.manual(tenantId, async (op) => {
      const make = this.served.find(tenantId, 'make', makeId);
      if (!make) throw notVerified();
      const models = await this.models(op, make.category, makeId);
      for (const m of models)
        this.served.remember(tenantId, make.category, 'model', m.id, {
          label: m.label,
          makeLabel: make.label,
        });
      return models.map(toItem);
    });
  }

  async listTypes(tenantId: string, modelId: string): Promise<IadaListResult> {
    return this.manual(tenantId, async (op) => {
      const model = this.served.find(tenantId, 'model', modelId);
      if (!model) throw notVerified();
      const types = await this.types(op, model.category, modelId);
      for (const t of types)
        this.served.remember(tenantId, model.category, 'type', t.id, {
          label: `${model.makeLabel ?? ''} ${t.label}`.trim(),
        });
      return types.map(toItem);
    });
  }

  /** Guarda el perfil `IADA` del tipo que el mecánico eligió a mano. Siempre gasta 1 operación. */
  async selectType(
    tenantId: string,
    actor: IadaActor,
    rawPlate: string,
    typeId: string,
  ): Promise<IadaSelectResult> {
    if (!(await this.store.isEnabled(tenantId))) return { status: 'DISABLED' };
    const plate = requireFluidPlate(rawPlate);
    if (!this.provider.isConfigured()) return { status: 'UNAVAILABLE' };
    const type = this.served.find(tenantId, 'type', typeId);
    if (!type) throw notVerified();
    this.limiter.acquire(tenantId);

    try {
      const components = await this.limiter.run(tenantId, () =>
        this.provider.getRecommendation(typeId),
      );
      const profile = await this.store.save({
        tenantId,
        userId: actor.userId,
        plate,
        source: IADA_SOURCE,
        sourceVehicleId: typeId,
        vehicleLabel: type.label,
        components,
      });
      return { status: 'OK', profile };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logFailure(error);
      return { status: 'UNAVAILABLE' };
    }
  }

  private async manual(
    tenantId: string,
    run: (op: IadaOperation) => Promise<IadaItem[]>,
  ): Promise<IadaListResult> {
    if (!(await this.store.isEnabled(tenantId))) return { status: 'DISABLED' };
    if (!this.provider.isConfigured()) return { status: 'UNAVAILABLE' };
    const op = new IadaOperation(this.limiter, tenantId, false);
    try {
      return { status: 'OK', items: await run(op) };
    } catch (error) {
      // 400 (no verificado) y 429 (cupo) siguen su camino; el resto es «no disponible».
      if (error instanceof HttpException) throw error;
      this.logFailure(error);
      return { status: 'UNAVAILABLE' };
    }
  }

  /** Solo el tipo y el estado HTTP: nunca la matrícula ni el cuerpo. */
  private logFailure(error: unknown) {
    const err =
      error instanceof FluidsSourceError
        ? error
        : new FluidsSourceError('BAD_RESPONSE');
    this.logger.warn(
      `Fluidos IADA no disponible: ${err.kind}${err.status ? ` (estado ${err.status})` : ''}`,
    );
  }
}
