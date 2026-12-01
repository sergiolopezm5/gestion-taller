import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistantDraft,
  AssistantDraftStatus,
  Prisma,
  Role,
} from '@prisma/client';
import { IMPLIED_ROLES } from '../common/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  ActionApplier,
  ApplyContext,
  AssistantApplierRegistry,
} from './assistant-applier.registry';
import {
  ActorContext,
  AssistantResolverService,
  ResolutionOutcome,
} from './assistant-resolver.service';
import { AssistantSettingsService } from './assistant-settings.service';
import {
  CreateDraftDto,
  ListDraftsQueryDto,
  UpdateDraftDto,
} from './dto/assistant.dto';
import { policyFor } from './lib/action-policy';
import { describeApplyError } from './lib/apply-error';
import { ASSISTANT_LIMITS } from './lib/assistant-limits';
import {
  AssistantActionStatus,
  AssistantActionV1,
} from './lib/assistant.types';
import {
  ClockParseResult,
  ParsedClockAction,
  parseClockCommand,
} from './lib/clock-parser';

const NOTICE_ONLY_CLOCKS =
  'Con el plan del taller el asistente solo entiende fichajes: «empieza fichaje en la 1234 BCD» o «para fichaje».';
const NOTICE_NOT_IN_PLAN =
  'Apuntar mano de obra, material o crear una OT por voz no está incluido en el plan del taller.';

/** Estados de acción que ya no se tocan al confirmar o aprobar. */
const SETTLED: AssistantActionStatus[] = ['APPLIED', 'REJECTED', 'BLOCKED'];

function isAdmin(role: Role) {
  return IMPLIED_ROLES[role].includes(Role.ADMIN);
}

/**
 * Borradores del asistente: crear, corregir, confirmar, aprobar, rechazar y descartar.
 * Nunca registra ni incluye en excepciones la transcripción o el texto del usuario.
 */
@Injectable()
export class AssistantDraftsService {
  private readonly logger = new Logger(AssistantDraftsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: AssistantResolverService,
    private readonly settings: AssistantSettingsService,
    private readonly appliers: AssistantApplierRegistry,
  ) {}

  // ---------------------------------------------------------------- crear

  async create(tenantId: string, actor: ActorContext, dto: CreateDraftDto) {
    if (!(await this.settings.isEnabled(tenantId))) {
      throw new ForbiddenException(
        'El asistente de voz está desactivado en este taller',
      );
    }
    const text = dto.text.trim();
    if (!text)
      throw new BadRequestException('Escribe o dicta lo que necesitas');
    const contextWorkOrderId = dto.contextWorkOrderId ?? null;
    if (contextWorkOrderId)
      await this.resolver.assertWorkOrderInTenant(tenantId, contextWorkOrderId);

    const parsed = parseClockCommand(text);
    const actions: AssistantActionV1[] = [];
    if (parsed.action)
      actions.push(
        await this.buildClockAction(
          tenantId,
          actor,
          'a1',
          parsed.action,
          contextWorkOrderId,
        ),
      );

    const row = await this.prisma.assistantDraft.create({
      data: {
        tenantId,
        authorUserId: actor.userId,
        authorRole: actor.role,
        source: 'TEXT',
        usedAi: false,
        transcript: text,
        contextWorkOrderId,
        workOrderId: this.primaryWorkOrderId(actions),
        actions: actions as unknown as Prisma.InputJsonValue,
        status: 'OPEN',
        expiresAt: new Date(
          Date.now() +
            ASSISTANT_LIMITS.DRAFT_TTL_DAYS * ASSISTANT_LIMITS.DAY_MS,
        ),
      },
    });
    return this.toResponse(row, parsed);
  }

  private async buildClockAction(
    tenantId: string,
    actor: ActorContext,
    key: string,
    parsed: ParsedClockAction,
    contextWorkOrderId: string | null,
  ): Promise<AssistantActionV1> {
    const base: AssistantActionV1 = {
      key,
      type: parsed.type,
      status: 'BLOCKED',
      blockedReason: null,
      input: {
        plateHint: parsed.plateHint,
        digitsHint: parsed.digitsHint,
        jobHint: parsed.jobHint,
      },
      resolved: {},
      doubts: [],
      warnings: [],
      result: null,
      error: null,
    };
    const policy = policyFor(
      parsed.type,
      actor.role,
      this.appliers.implementedTypes(),
    );
    if (policy.mode === 'BLOCKED')
      return { ...base, blockedReason: policy.reason };
    const outcome =
      parsed.type === 'CLOCK_START'
        ? await this.resolver.resolveClockStart(tenantId, actor, base.input, {
            contextWorkOrderId,
          })
        : await this.resolver.resolveClockStop(tenantId, actor, base.input);
    return this.withOutcome(base, outcome);
  }

  private withOutcome(
    action: AssistantActionV1,
    outcome: ResolutionOutcome,
  ): AssistantActionV1 {
    return {
      ...action,
      status: outcome.status,
      blockedReason: outcome.blockedReason,
      resolved: outcome.resolved,
      doubts: outcome.doubts,
      warnings: outcome.warnings,
      result: null,
      error: null,
    };
  }

  // ---------------------------------------------------------------- leer

  async list(tenantId: string, actor: ActorContext, query: ListDraftsQueryDto) {
    const scope = query.scope ?? 'mine';
    if (scope === 'approval' && !isAdmin(actor.role)) {
      throw new ForbiddenException(
        'Solo un administrador puede ver la bandeja de aprobación',
      );
    }
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? ASSISTANT_LIMITS.DEFAULT_PAGE_SIZE;
    const where: Prisma.AssistantDraftWhereInput = TenantPrisma.where(
      tenantId,
      {
        expiresAt: { gt: new Date() },
        ...(scope === 'mine'
          ? {
              authorUserId: actor.userId,
              ...(query.status ? { status: query.status } : {}),
            }
          : { status: query.status ?? AssistantDraftStatus.PENDING_APPROVAL }),
      },
    );
    const [rows, total] = await Promise.all([
      this.prisma.assistantDraft.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.assistantDraft.count({ where }),
    ]);
    return {
      items: rows.map((row) => this.toResponse(row)),
      total,
      page,
      pageSize,
    };
  }

  async get(tenantId: string, actor: ActorContext, id: string) {
    return this.toResponse(await this.findVisible(tenantId, actor, id));
  }

  /** Borrador vivo del taller; el autor o un administrador lo ven, el resto recibe 404. */
  private async findVisible(
    tenantId: string,
    actor: ActorContext,
    id: string,
  ): Promise<AssistantDraft> {
    const row = await this.prisma.assistantDraft.findFirst({
      where: TenantPrisma.where(tenantId, {
        id,
        expiresAt: { gt: new Date() },
      }),
    });
    if (!row || (row.authorUserId !== actor.userId && !isAdmin(actor.role))) {
      throw new NotFoundException('El borrador no existe');
    }
    return row;
  }

  /** Borrador vivo del propio autor; cualquier otro (también un administrador) recibe 404. */
  private async findOwn(
    tenantId: string,
    actor: ActorContext,
    id: string,
  ): Promise<AssistantDraft> {
    const row = await this.prisma.assistantDraft.findFirst({
      where: TenantPrisma.where(tenantId, {
        id,
        authorUserId: actor.userId,
        expiresAt: { gt: new Date() },
      }),
    });
    if (!row) throw new NotFoundException('El borrador no existe');
    return row;
  }

  private async findAny(tenantId: string, id: string): Promise<AssistantDraft> {
    const row = await this.prisma.assistantDraft.findFirst({
      where: TenantPrisma.where(tenantId, {
        id,
        expiresAt: { gt: new Date() },
      }),
    });
    if (!row) throw new NotFoundException('El borrador no existe');
    return row;
  }

  // ---------------------------------------------------------------- corregir

  async update(
    tenantId: string,
    actor: ActorContext,
    id: string,
    dto: UpdateDraftDto,
  ) {
    const row = await this.findVisible(tenantId, actor, id);
    const isAuthor = row.authorUserId === actor.userId;
    if (row.status === 'OPEN') {
      if (!isAuthor)
        throw new ForbiddenException(
          'Solo el autor puede modificar un borrador abierto',
        );
    } else if (row.status === 'PENDING_APPROVAL') {
      if (!isAdmin(actor.role)) {
        throw new ForbiddenException(
          'Solo un administrador puede corregir un borrador pendiente de aprobación',
        );
      }
    } else {
      throw new ConflictException('El borrador ya no se puede modificar');
    }
    if (dto.revision !== row.revision || this.isClaimed(row)) {
      throw new ConflictException(
        'El borrador ha cambiado. Recárgalo y vuelve a intentarlo',
      );
    }

    let actions = this.readActions(row);
    for (const patch of dto.actions ?? []) {
      const index = actions.findIndex((a) => a.key === patch.key);
      if (index < 0)
        throw new BadRequestException(
          'La acción indicada no existe en el borrador',
        );
      const current = actions[index];
      if (current.status === 'APPLIED' || current.status === 'REJECTED') {
        throw new BadRequestException('Esa acción ya no se puede corregir');
      }
      const outcome = await this.resolver.applyCorrection(
        tenantId,
        { userId: actor.userId, role: actor.role },
        row.contextWorkOrderId,
        current,
        patch.resolved,
      );
      const policy = policyFor(
        current.type,
        actor.role,
        this.appliers.implementedTypes(),
      );
      const next = this.withOutcome(current, outcome);
      actions = actions.map((a, i) =>
        i !== index
          ? a
          : policy.mode === 'BLOCKED'
            ? { ...next, status: 'BLOCKED', blockedReason: policy.reason }
            : next,
      );
    }

    const { count } = await this.prisma.assistantDraft.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: row.id,
        revision: row.revision,
        status: row.status,
      }),
      data: {
        ...(dto.actions
          ? {
              actions: actions as unknown as Prisma.InputJsonValue,
              workOrderId: this.primaryWorkOrderId(actions),
            }
          : {}),
        ...(dto.transcript !== undefined
          ? { transcript: dto.transcript.trim() }
          : {}),
        revision: { increment: 1 },
      },
    });
    if (count === 0)
      throw new ConflictException(
        'El borrador ha cambiado. Recárgalo y vuelve a intentarlo',
      );
    return this.reload(tenantId, row.id);
  }

  // ---------------------------------------------------------------- confirmar

  async confirm(tenantId: string, actor: ActorContext, id: string) {
    const row = await this.findOwn(tenantId, actor, id);
    if (row.status !== 'OPEN')
      throw new ConflictException('El borrador ya no está abierto');

    const implemented = this.appliers.implementedTypes();
    let actions = this.readActions(row).map((a) => {
      if (SETTLED.includes(a.status)) return a;
      const policy = policyFor(a.type, actor.role, implemented);
      return policy.mode === 'BLOCKED'
        ? { ...a, status: 'BLOCKED' as const, blockedReason: policy.reason }
        : a;
    });
    const live = actions.filter((a) => !SETTLED.includes(a.status));
    if (live.some((a) => a.status === 'NEEDS_INPUT')) {
      throw new BadRequestException('Hay acciones con dudas por resolver');
    }
    if (live.length === 0)
      throw new BadRequestException(
        'No hay ninguna acción que se pueda confirmar',
      );

    const revision = await this.claim(tenantId, row, [
      AssistantDraftStatus.OPEN,
    ]);

    // Lo que aplica el propio autor se aplica ya; lo que necesita aprobación pasa a la bandeja.
    const ctx = this.applyContext(tenantId, actor, row.id);
    actions = await this.mapActions(actions, async (action) => {
      if (SETTLED.includes(action.status)) return action;
      const mode = policyFor(action.type, actor.role, implemented).mode;
      return mode === 'APPROVAL'
        ? { ...action, status: 'PENDING_APPROVAL' as const, error: null }
        : this.applyOne(ctx, action);
    });

    const now = new Date();
    const failed = actions.some((a) => a.status === 'FAILED');
    const status = failed
      ? AssistantDraftStatus.OPEN
      : actions.some((a) => a.status === 'PENDING_APPROVAL')
        ? AssistantDraftStatus.PENDING_APPROVAL
        : AssistantDraftStatus.APPLIED;
    await this.persistOutcome(tenantId, row.id, revision, {
      actions,
      status,
      confirmedAt: row.confirmedAt ?? now,
      ...(status === 'APPLIED' ? { appliedAt: now } : {}),
    });
    return this.reload(tenantId, row.id);
  }

  // ---------------------------------------------------------------- aprobar y rechazar

  async approve(tenantId: string, actor: ActorContext, id: string) {
    if (!isAdmin(actor.role))
      throw new ForbiddenException(
        'Solo un administrador puede aprobar o rechazar',
      );
    const row = await this.findAny(tenantId, id);
    if (row.status !== 'PENDING_APPROVAL')
      throw new ConflictException(
        'El borrador no está pendiente de aprobación',
      );

    const revision = await this.claim(tenantId, row, [
      AssistantDraftStatus.PENDING_APPROVAL,
    ]);
    // Se aplica con la identidad y el rol del administrador que aprueba.
    const ctx = this.applyContext(tenantId, actor, row.id);
    const actions = await this.mapActions(
      this.readActions(row),
      async (action) =>
        action.status === 'PENDING_APPROVAL' || action.status === 'FAILED'
          ? this.applyOne(ctx, action)
          : action,
    );

    const now = new Date();
    const status = actions.some((a) => a.status === 'FAILED')
      ? AssistantDraftStatus.PENDING_APPROVAL
      : AssistantDraftStatus.APPLIED;
    await this.persistOutcome(tenantId, row.id, revision, {
      actions,
      status,
      approvedByUserId: actor.userId,
      approvedAt: now,
      ...(status === 'APPLIED' ? { appliedAt: now } : {}),
    });
    return this.reload(tenantId, row.id);
  }

  async reject(
    tenantId: string,
    actor: ActorContext,
    id: string,
    reason?: string,
  ) {
    if (!isAdmin(actor.role))
      throw new ForbiddenException(
        'Solo un administrador puede aprobar o rechazar',
      );
    const row = await this.findAny(tenantId, id);
    if (row.status !== 'PENDING_APPROVAL')
      throw new ConflictException(
        'El borrador no está pendiente de aprobación',
      );
    const actions = this.readActions(row).map((a) =>
      a.status === 'PENDING_APPROVAL' || a.status === 'FAILED'
        ? { ...a, status: 'REJECTED' as const }
        : a,
    );
    const { count } = await this.prisma.assistantDraft.updateMany({
      where: this.guardedWhere(tenantId, row, [
        AssistantDraftStatus.PENDING_APPROVAL,
      ]),
      data: {
        status: AssistantDraftStatus.REJECTED,
        actions: actions as unknown as Prisma.InputJsonValue,
        rejectedByUserId: actor.userId,
        rejectedAt: new Date(),
        rejectReason: reason?.trim() || null,
        revision: { increment: 1 },
      },
    });
    if (count === 0)
      throw new ConflictException(
        'Otra persona está gestionando este borrador',
      );
    return this.reload(tenantId, row.id);
  }

  async discard(tenantId: string, actor: ActorContext, id: string) {
    const row = await this.findOwn(tenantId, actor, id);
    if (row.status !== 'OPEN' && row.status !== 'PENDING_APPROVAL') {
      throw new ConflictException('El borrador ya no se puede descartar');
    }
    const { count } = await this.prisma.assistantDraft.updateMany({
      where: this.guardedWhere(tenantId, row, [
        AssistantDraftStatus.OPEN,
        AssistantDraftStatus.PENDING_APPROVAL,
      ]),
      data: {
        status: AssistantDraftStatus.DISCARDED,
        revision: { increment: 1 },
      },
    });
    if (count === 0)
      throw new ConflictException(
        'El borrador ha cambiado. Recárgalo y vuelve a intentarlo',
      );
    return this.reload(tenantId, row.id);
  }

  // ---------------------------------------------------------------- concurrencia y aplicación

  private isClaimed(row: Pick<AssistantDraft, 'applyingAt'>): boolean {
    return (
      !!row.applyingAt &&
      row.applyingAt.getTime() > Date.now() - ASSISTANT_LIMITS.CLAIM_TTL_MS
    );
  }

  /** Condición común: misma revisión, estado esperado y sin reclamo vigente. */
  private guardedWhere(
    tenantId: string,
    row: AssistantDraft,
    statuses: AssistantDraftStatus[],
  ): Prisma.AssistantDraftWhereInput {
    const stale = new Date(Date.now() - ASSISTANT_LIMITS.CLAIM_TTL_MS);
    return TenantPrisma.where(tenantId, {
      id: row.id,
      revision: row.revision,
      status: { in: statuses },
      OR: [{ applyingAt: null }, { applyingAt: { lt: stale } }],
    });
  }

  /** Reclama el borrador para aplicarlo. Devuelve la revisión nueva; 409 si otra persona se adelantó. */
  private async claim(
    tenantId: string,
    row: AssistantDraft,
    statuses: AssistantDraftStatus[],
  ): Promise<number> {
    const { count } = await this.prisma.assistantDraft.updateMany({
      where: this.guardedWhere(tenantId, row, statuses),
      data: { applyingAt: new Date(), revision: { increment: 1 } },
    });
    if (count === 0)
      throw new ConflictException('Otra persona está aplicando este borrador');
    return row.revision + 1;
  }

  private async persistOutcome(
    tenantId: string,
    id: string,
    revision: number,
    data: {
      actions: AssistantActionV1[];
      status: AssistantDraftStatus;
      confirmedAt?: Date;
      approvedByUserId?: string;
      approvedAt?: Date;
      appliedAt?: Date;
    },
  ) {
    const { count } = await this.prisma.assistantDraft.updateMany({
      where: TenantPrisma.where(tenantId, { id, revision }),
      data: {
        ...data,
        actions: data.actions as unknown as Prisma.InputJsonValue,
        applyingAt: null,
      },
    });
    if (count === 0)
      throw new ConflictException(
        'El borrador cambió mientras se aplicaba. Recárgalo para ver el resultado',
      );
  }

  private applyContext(
    tenantId: string,
    actor: ActorContext,
    draftId: string,
  ): ApplyContext {
    return { tenantId, userId: actor.userId, role: actor.role, draftId };
  }

  /** Secuencial: una acción que falla no impide las siguientes y las ya aplicadas no se repiten. */
  private async mapActions(
    actions: AssistantActionV1[],
    fn: (action: AssistantActionV1) => Promise<AssistantActionV1>,
  ): Promise<AssistantActionV1[]> {
    const out: AssistantActionV1[] = [];
    for (const action of actions) out.push(await fn(action));
    return out;
  }

  private async applyOne(
    ctx: ApplyContext,
    action: AssistantActionV1,
  ): Promise<AssistantActionV1> {
    const applier: ActionApplier | undefined = this.appliers.get(action.type);
    if (!applier)
      return {
        ...action,
        status: 'FAILED',
        error: 'Esta acción todavía no está disponible',
      };
    try {
      const result = await applier.apply(ctx, action);
      return { ...action, status: 'APPLIED', result, error: null };
    } catch (error) {
      // Solo ids y el tipo de error: nunca el texto del usuario ni el mensaje original.
      this.logger.warn(
        `Acción ${action.key} del borrador ${ctx.draftId} no aplicada (${error instanceof Error ? error.name : 'error'})`,
      );
      return {
        ...action,
        status: 'FAILED',
        result: null,
        error: describeApplyError(error),
      };
    }
  }

  // ---------------------------------------------------------------- utilidades

  private async reload(tenantId: string, id: string) {
    const row = await this.prisma.assistantDraft.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!row) throw new NotFoundException('El borrador no existe');
    return this.toResponse(row);
  }

  private readActions(row: AssistantDraft): AssistantActionV1[] {
    return Array.isArray(row.actions)
      ? (row.actions as unknown as AssistantActionV1[])
      : [];
  }

  private primaryWorkOrderId(actions: AssistantActionV1[]): string | null {
    const id = actions
      .map((a) => a.resolved.workOrderId)
      .find((v) => typeof v === 'string');
    return typeof id === 'string' ? id : null;
  }

  /** La fila más un `notice` y `notUnderstood` derivados (no se guardan). */
  private toResponse(row: AssistantDraft, parsed?: ClockParseResult) {
    const actions = this.readActions(row);
    const base = {
      id: row.id,
      status: row.status,
      source: row.source,
      authorUserId: row.authorUserId,
      authorRole: row.authorRole,
      transcript: row.transcript,
      contextWorkOrderId: row.contextWorkOrderId,
      workOrderId: row.workOrderId,
      actions,
      revision: row.revision,
      confirmedAt: row.confirmedAt,
      approvedByUserId: row.approvedByUserId,
      approvedAt: row.approvedAt,
      rejectedByUserId: row.rejectedByUserId,
      rejectedAt: row.rejectedAt,
      rejectReason: row.rejectReason,
      appliedAt: row.appliedAt,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
    if (actions.length > 0)
      return {
        ...base,
        notice: null as string | null,
        notUnderstood: [] as string[],
      };
    const mentionsAi = (parsed ?? parseClockCommand(row.transcript))
      .mentionsAiActions;
    return {
      ...base,
      notice: mentionsAi ? NOTICE_NOT_IN_PLAN : NOTICE_ONLY_CLOCKS,
      notUnderstood: [row.transcript],
    };
  }
}
