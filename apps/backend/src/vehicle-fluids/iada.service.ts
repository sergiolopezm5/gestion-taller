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

  async call<T>(fn: () => Promise<T>): Promise<T> {
    if (this.cancelled || (this.deadline && this.clock() > this.deadline))
      throw new FluidsSourceError('TIMEOUT');
    if (!this.acquired) {
      this.limiter.acquire(this.tenantId);
      this.acquired = true;
    }
    return this.limiter.run(fn);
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

  // --- Catálogo (caché global, red solo si falla) -------------------------------------------

  private async makes(op: IadaOperation): Promise<IadaOption[]> {
    const cached = this.catalog.getMakes();
    if (cached) return cached;
    const list = await op.call(() => this.provider.listMakes());
    this.catalog.setMakes(list);
    return list;
  }

  private async models(
    op: IadaOperation,
    makeId: string,
  ): Promise<IadaOption[]> {
    const cached = this.catalog.getModels(makeId);
    if (cached) return cached;
    const list = await op.call(() => this.provider.listModels(makeId));
    this.catalog.setModels(makeId, list);
    return list;
  }

  private async types(
    op: IadaOperation,
    modelId: string,
  ): Promise<IadaOption[]> {
    const cached = this.catalog.getTypes(modelId);
    if (cached) return cached;
    const list = await op.call(() => this.provider.listTypes(modelId));
    this.catalog.setTypes(modelId, list);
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

  private async cross(
    op: IadaOperation,
    tenantId: string,
    actor: IadaActor,
    plate: string,
    source: FluidSourceName,
    variant: FluidVariant,
  ): Promise<IadaCross> {
    const makes = await this.makes(op);
    if (source === 'TOTALENERGIES') {
      return this.preselectFrom(op, tenantId, variant, makes);
    }

    const make = pickMake(variant.make, makes);
    if (!make) return { status: 'NONE' };
    const allModels = await this.models(op, make.id);
    const models = pickModels(variant.model, variant, allModels).slice(
      0,
      FLUIDS_LIMITS.IADA_MAX_MODELS,
    );
    const groups: IadaTypeGroup[] = [];
    for (const model of models) {
      groups.push({ make, model, types: await this.types(op, model.id) });
    }

    const match = pickType(variant, groups);
    if (match.status !== 'MATCHED') {
      // Sin red extra: la marca y los modelos ya cargados precargan los selectores manuales.
      const preselect = buildPreselect(make, variant.model, variant, allModels);
      this.rememberPreselect(tenantId, make, preselect);
      if (match.status === 'NONE') return { status: 'NONE', preselect };
      for (const c of match.candidates)
        this.served.remember(tenantId, 'type', c.typeId, { label: c.label });
      return { status: 'AMBIGUOUS', candidates: match.candidates, preselect };
    }

    const { typeId, label } = match.candidate;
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

  /** TotalEnergies no se cruza solo: se sugiere la marca y los modelos de su serie. */
  private async preselectFrom(
    op: IadaOperation,
    tenantId: string,
    variant: FluidVariant,
    makes: IadaOption[],
  ): Promise<IadaCross> {
    const make = pickPreselectMake(variant.make, makes);
    if (!make) return { status: 'NONE' };
    const models = await this.models(op, make.id);
    const preselect: IadaPreselect = buildPreselect(
      make,
      variant.model,
      variant,
      models,
    );
    this.rememberPreselect(tenantId, make, preselect);
    return { status: 'NONE', preselect };
  }

  /** Los modelos sugeridos quedan verificados para ese taller (`iada/types`). */
  private rememberPreselect(
    tenantId: string,
    make: IadaOption,
    preselect: IadaPreselect,
  ) {
    for (const m of preselect.models)
      this.served.remember(tenantId, 'model', m.modelId, {
        label: m.label,
        makeLabel: make.label,
      });
  }

  // --- Selectores manuales ------------------------------------------------------------------

  async listMakes(tenantId: string): Promise<IadaListResult> {
    return this.manual(tenantId, async (op) => {
      const makes = await this.makes(op);
      return makes.map(toItem);
    });
  }

  async listModels(tenantId: string, makeId: string): Promise<IadaListResult> {
    return this.manual(tenantId, async (op) => {
      const make = (await this.makes(op)).find((m) => m.id === makeId);
      if (!make) throw notVerified();
      const models = await this.models(op, make.id);
      for (const m of models)
        this.served.remember(tenantId, 'model', m.id, {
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
      const types = await this.types(op, modelId);
      for (const t of types)
        this.served.remember(tenantId, 'type', t.id, {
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
      const components = await this.limiter.run(() =>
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
