import { Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { StartOwnEntryDto } from '../time-entries/dto/start-own-entry.dto';
import { TimeEntriesService } from '../time-entries/time-entries.service';
import { AssistantActionType, AssistantActionV1 } from './lib/assistant.types';

/** Identidad con la que se aplica: la del JWT de quien confirma o aprueba, nunca el `authorRole` guardado. */
export interface ApplyContext {
  tenantId: string;
  userId: string;
  role: Role;
  draftId: string;
}

export interface ActionApplier {
  /** Aplica la acción con los servicios existentes y devuelve los ids creados. Lanza si falla. */
  apply(
    ctx: ApplyContext,
    action: AssistantActionV1,
  ): Promise<Record<string, unknown>>;
}

function requiredId(action: AssistantActionV1, field: string): string {
  const value = action.resolved[field];
  if (typeof value !== 'string' || !value)
    throw new NotFoundException('Falta un dato de la acción');
  return value;
}

/**
 * Registro `type → applier`. Las acciones nuevas (T-0018b) se registran aquí; los tests
 * pueden registrar un applier ficticio con `register`. Las acciones registradas son las
 * "implementadas" a efectos de política y capacidades.
 */
@Injectable()
export class AssistantApplierRegistry {
  private readonly appliers = new Map<AssistantActionType, ActionApplier>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly timeEntries: TimeEntriesService,
  ) {
    this.register('CLOCK_START', {
      apply: async (ctx, action) => {
        const dto = Object.assign(new StartOwnEntryDto(), {
          workOrderId: requiredId(action, 'workOrderId'),
          workOrderServiceId: requiredId(action, 'workOrderServiceId'),
          workOrderServiceLaborId:
            typeof action.resolved.workOrderServiceLaborId === 'string'
              ? action.resolved.workOrderServiceLaborId
              : undefined,
        });
        const entry = await this.timeEntries.startOwn(
          ctx.tenantId,
          ctx.userId,
          dto,
          ctx.role,
        );
        return { timeEntryId: entry.id };
      },
    });
    this.register('CLOCK_STOP', {
      apply: async (ctx, action) => {
        const timeEntryId = requiredId(action, 'timeEntryId');
        // Solo se para el fichaje del propio autor, aunque quien aplique sea de gestión.
        const own = await this.prisma.timeEntry.findFirst({
          where: TenantPrisma.where(ctx.tenantId, {
            id: timeEntryId,
            userId: ctx.userId,
          }),
          select: { id: true },
        });
        if (!own) throw new NotFoundException('Time entry not found');
        const entry = await this.timeEntries.stopEntry(
          ctx.tenantId,
          timeEntryId,
          ctx.userId,
          ctx.role,
        );
        return { timeEntryId: entry.id };
      },
    });
  }

  register(type: AssistantActionType, applier: ActionApplier): void {
    this.appliers.set(type, applier);
  }

  unregister(type: AssistantActionType): void {
    this.appliers.delete(type);
  }

  get(type: AssistantActionType): ActionApplier | undefined {
    return this.appliers.get(type);
  }

  has(type: AssistantActionType): boolean {
    return this.appliers.has(type);
  }

  /** Tipos con applier registrado. */
  implementedTypes(): ReadonlySet<AssistantActionType> {
    return new Set(this.appliers.keys());
  }
}
