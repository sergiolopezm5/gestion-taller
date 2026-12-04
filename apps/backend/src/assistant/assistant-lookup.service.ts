import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { OPEN_WORK_ORDER_WHERE } from '../work-orders/lib/work-order-status';
import { AssistantSettingsService } from './assistant-settings.service';
import { LookupQueryDto } from './dto/assistant.dto';
import { formatPlate, plateRuns } from './lib/spoken-plate';
import {
  OPEN_WO_SELECT,
  OpenWorkOrder,
  woLabel,
} from './lib/work-order-labels';

const DEFAULT_PAGE_SIZE = 10;
const MIN_VEHICLE_QUERY = 2;
const insensitive = 'insensitive' as const;

export interface LookupResult {
  items: { id: string; label: string }[];
  total: number;
}

/**
 * Condiciones para encontrar una matrícula: la que contiene lo escrito tal cual o todos sus
 * tramos de letras y dígitos (la guardada puede llevar espacios o guiones: "AB-123-CD" se
 * encuentra con "ab123cd"). `wrap` coloca el filtro sobre el campo o la relación.
 */
function plateConditions<T>(
  q: string,
  wrap: (filter: Prisma.StringFilter) => T,
): (T | { AND: T[] })[] {
  const runs = plateRuns(q).filter((r) => r.length >= 2);
  const exact = wrap({ contains: q, mode: insensitive });
  return runs.length > 0
    ? [
        exact,
        { AND: runs.map((r) => wrap({ contains: r, mode: insensitive })) },
      ]
    : [exact];
}

const text = (q: string): Prisma.StringFilter => ({
  contains: q,
  mode: insensitive,
});

/**
 * Búsquedas de solo lectura para las dudas del asistente (OT y vehículos). Todo acotado al
 * tenant y devolviendo solo `{ id, label }`: el asistente no abre más datos de los que ya
 * muestra una duda.
 */
@Injectable()
export class AssistantLookupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AssistantSettingsService,
  ) {}

  private async assertEnabled(tenantId: string) {
    if (!(await this.settings.isEnabled(tenantId)))
      throw new ForbiddenException(
        'El asistente de voz está desactivado en este taller',
      );
  }

  private paging(query: LookupQueryDto) {
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    return { skip: ((query.page ?? 1) - 1) * pageSize, take: pageSize };
  }

  /** OT abiertas (mismo criterio que fichaje, MO y material), las más recientes primero. */
  async workOrders(
    tenantId: string,
    query: LookupQueryDto,
  ): Promise<LookupResult> {
    await this.assertEnabled(tenantId);
    const q = query.q?.trim() ?? '';
    const search: Prisma.WorkOrderWhereInput[] = q
      ? [
          ...plateConditions(q, (plate) => ({ vehicle: { plate } })),
          ...plateConditions(q, (vehiclePlateText) => ({ vehiclePlateText })),
          ...(/^\d+$/.test(q) ? [{ internalNumber: text(q) }] : []),
          { title: text(q) },
          { customer: { name: text(q) } },
          { customer: { companyName: text(q) } },
          { customerContactName: text(q) },
        ]
      : [];
    const where = TenantPrisma.where(tenantId, {
      ...OPEN_WORK_ORDER_WHERE,
      ...(search.length ? { OR: search } : {}),
    });
    const [rows, total] = await Promise.all([
      this.prisma.workOrder.findMany({
        where,
        select: OPEN_WO_SELECT,
        orderBy: { createdAt: 'desc' },
        ...this.paging(query),
      }) as Promise<OpenWorkOrder[]>,
      this.prisma.workOrder.count({ where }),
    ]);
    return {
      items: rows.map((wo) => ({ id: wo.id, label: woLabel(wo) })),
      total,
    };
  }

  /** Vehículos del taller por matrícula, marca o modelo (para elegir en «crear OT»). */
  async vehicles(
    tenantId: string,
    query: LookupQueryDto,
  ): Promise<LookupResult> {
    await this.assertEnabled(tenantId);
    const q = query.q?.trim() ?? '';
    // Sin texto suficiente no se lista el parque de vehículos del taller (SEC-28).
    if (q.length < MIN_VEHICLE_QUERY) return { items: [], total: 0 };
    const search: Prisma.VehicleWhereInput[] = q
      ? [
          ...plateConditions(q, (plate) => ({ plate })),
          { brand: text(q) },
          { model: text(q) },
        ]
      : [];
    const where = TenantPrisma.where(
      tenantId,
      search.length ? { OR: search } : {},
    );
    const [rows, total] = await Promise.all([
      this.prisma.vehicle.findMany({
        where,
        select: {
          id: true,
          plate: true,
          brand: true,
          model: true,
          customer: { select: { name: true } },
        },
        orderBy: [{ plate: 'asc' }, { id: 'asc' }],
        ...this.paging(query),
      }),
      this.prisma.vehicle.count({ where }),
    ]);
    return {
      items: rows.map((v) => ({
        id: v.id,
        label: [
          formatPlate(v.plate),
          [v.brand, v.model].filter(Boolean).join(' '),
          v.customer?.name,
        ]
          .filter(Boolean)
          .join(' · '),
      })),
      total,
    };
  }
}
