import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AssistantDraft,
  AssistantDraftStatus,
  Prisma,
  PushKind,
  Role,
  VoiceSttProvider,
} from '@prisma/client';
import { IMPLIED_ROLES } from '../common/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { PushService } from '../push/push.service';
import {
  ActionApplier,
  ApplyContext,
  AssistantApplierRegistry,
} from './assistant-applier.registry';
import {
  AssistantInterpreterService,
  InterpretOptions,
  Interpretation,
  InterpretedAction,
} from './assistant-interpreter.service';
import {
  ActorContext,
  AssistantResolverService,
  CreateAppointmentInput,
  ExistingAppointmentInput,
  CreateWorkOrderInput,
  LaborInput,
  MaterialInput,
  ResolutionOutcome,
} from './assistant-resolver.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantSettingsService } from './assistant-settings.service';
import {
  AssistantTranscriberService,
  CloudStt,
} from './assistant-transcriber.service';
import {
  CreateDraftDto,
  ListDraftsQueryDto,
  RedictateDraftDto,
  UpdateDraftDto,
} from './dto/assistant.dto';
import { APPROVAL_TYPES, policyFor } from './lib/action-policy';
import { describeApplyError } from './lib/apply-error';
import { buildEntities } from './lib/assistant-entities';
import { UploadedAudio, validateAudio } from './lib/audio';
import { ASSISTANT_LIMITS } from './lib/assistant-limits';
import {
  NOTICE_NOT_IN_PLAN,
  NOTICE_ONLY_CLOCKS,
} from './lib/assistant-notices';
import {
  AssistantActionStatus,
  AssistantActionV1,
} from './lib/assistant.types';
import { parseClockCommand } from './lib/clock-parser';
import { carryChoices, isNotWorse, priorHints } from './lib/redictate';

/** Lo que el usuario envía: texto, o audio ya validado y con su voz a texto de nube resuelta. */
type DraftInput =
  | { kind: 'text'; text: string; browser: boolean }
  | {
      kind: 'audio';
      audio: { data: Buffer; mimeType: string };
      stt: CloudStt;
    };

/** Estados de acción que ya no se tocan al confirmar o aprobar. */
const SETTLED: AssistantActionStatus[] = ['APPLIED', 'REJECTED', 'BLOCKED'];

/** Nombre del autor para la bandeja (solo datos del propio tenant: la fila ya se filtró por él). */
const AUTHOR_INCLUDE = {
  author: { select: { displayName: true, email: true } },
} as const;

type DraftWithAuthor = AssistantDraft & {
  author?: { displayName: string | null; email: string | null } | null;
};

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
    private readonly interpreter: AssistantInterpreterService,
    private readonly limiter: AssistantRateLimiterService,
    private readonly transcriber: AssistantTranscriberService,
    // Opcional: los specs que construyen el servicio a mano no lo pasan (sin él no hay avisos).
    @Optional() private readonly push?: PushService,
  ) {}

  // ---------------------------------------------------------------- crear

  async create(
    tenantId: string,
    actor: ActorContext,
    dto: CreateDraftDto,
    file?: UploadedAudio,
  ) {
    await this.assertEnabled(tenantId);
    // Todo lo que puede rechazarse por la forma de la petición va antes del limitador:
    // una petición inválida no gasta cupo.
    const input = await this.readInput(tenantId, dto.text, file, dto.source);
    const contextWorkOrderId = dto.contextWorkOrderId ?? null;
    if (contextWorkOrderId)
      await this.resolver.assertWorkOrderInTenant(tenantId, contextWorkOrderId);

    return this.withQuota(tenantId, actor, async () => {
      const spoken = await this.textOf(tenantId, input);
      const { interpretation, actions } = await this.interpretAndResolve(
        tenantId,
        actor,
        spoken.text,
        contextWorkOrderId,
      );

      const row = await this.prisma.assistantDraft.create({
        data: {
          tenantId,
          authorUserId: actor.userId,
          authorRole: actor.role,
          source: spoken.source,
          sttProvider: spoken.sttProvider,
          usedAi: interpretation.usedAi,
          transcript: spoken.text,
          contextWorkOrderId,
          workOrderId: this.primaryWorkOrderId(actions),
          actions: actions as unknown as Prisma.InputJsonValue,
          notUnderstood: interpretation.notUnderstood,
          notice: interpretation.notice,
          status: 'OPEN',
          expiresAt: new Date(
            Date.now() +
              ASSISTANT_LIMITS.DRAFT_TTL_DAYS * ASSISTANT_LIMITS.DAY_MS,
          ),
        },
      });
      return this.toResponse(row);
    });
  }

  /**
   * "Volver a hablar": reinterpreta el texto o audio nuevo y sustituye las acciones de un
   * borrador `OPEN` del propio autor. Con IA reenvía el borrador resumido como pistas y
   * conserva lo que el usuario eligió en las acciones equivalentes; sin IA vuelve a analizar el
   * texto. Sube `revision` con el mismo guardado de siempre (409 si el borrador cambió).
   */
  async redictate(
    tenantId: string,
    actor: ActorContext,
    id: string,
    dto: RedictateDraftDto,
    file?: UploadedAudio,
  ) {
    await this.assertEnabled(tenantId);
    const row = await this.findOwn(tenantId, actor, id);
    if (row.status !== 'OPEN')
      throw new ConflictException('El borrador ya no está abierto');
    if (dto.revision !== row.revision || this.isClaimed(row))
      throw new ConflictException(
        'El borrador ha cambiado. Recárgalo y vuelve a intentarlo',
      );
    const previous = this.readActions(row);
    // Con acciones ya aplicadas, volver a interpretar las repetiría al confirmar.
    if (previous.some((a) => a.status === 'APPLIED'))
      throw new ConflictException(
        'El borrador ya tiene acciones aplicadas: descártalo y dicta uno nuevo',
      );
    const input = await this.readInput(tenantId, dto.text, file, dto.source);

    return this.withQuota(tenantId, actor, async () => {
      const spoken = await this.textOf(tenantId, input);
      const { interpretation, actions: fresh } = await this.interpretAndResolve(
        tenantId,
        actor,
        spoken.text,
        row.contextWorkOrderId,
        { previous: priorHints(previous) },
      );
      // Un fallo de la IA no borra el borrador: se queda como estaba y se explica.
      if (interpretation.failed)
        throw new BadGatewayException(interpretation.notice ?? undefined);
      const actions = interpretation.usedAi
        ? await this.conserveChoices(
            tenantId,
            actor,
            row.contextWorkOrderId,
            previous,
            fresh,
          )
        : fresh;

      const { count } = await this.prisma.assistantDraft.updateMany({
        where: this.guardedWhere(tenantId, row, [AssistantDraftStatus.OPEN]),
        data: {
          transcript: spoken.text,
          source: spoken.source,
          sttProvider: spoken.sttProvider,
          usedAi: interpretation.usedAi,
          notice: interpretation.notice,
          notUnderstood: interpretation.notUnderstood,
          actions: actions as unknown as Prisma.InputJsonValue,
          workOrderId: this.primaryWorkOrderId(actions),
          revision: { increment: 1 },
        },
      });
      if (count === 0)
        throw new ConflictException(
          'El borrador ha cambiado. Recárgalo y vuelve a intentarlo',
        );
      return this.reload(tenantId, row.id);
    });
  }

  /**
   * En las acciones nuevas equivalentes a una anterior (mismo `type` y misma pista) vuelve a
   * aplicar lo que eligió el usuario, validándolo otra vez con `applyCorrection` (ids del taller
   * y de la OT). Si ya no vale o deja la acción peor, se queda la resolución nueva.
   */
  private async conserveChoices(
    tenantId: string,
    actor: ActorContext,
    contextWorkOrderId: string | null,
    previous: AssistantActionV1[],
    fresh: AssistantActionV1[],
  ): Promise<AssistantActionV1[]> {
    const carried = carryChoices(previous, fresh);
    const out: AssistantActionV1[] = [];
    for (const [index, action] of fresh.entries()) {
      const resolved = carried[index];
      if (!resolved || action.status === 'BLOCKED') {
        out.push(action);
        continue;
      }
      try {
        const outcome = await this.resolver.applyCorrection(
          tenantId,
          actor,
          contextWorkOrderId,
          { ...action, resolved },
          {},
        );
        out.push(
          isNotWorse(outcome.status, action.status as 'READY' | 'NEEDS_INPUT')
            ? this.withOutcome(action, outcome)
            : action,
        );
      } catch {
        // Lo elegido ya no vale (OT cerrada, material desactivado…): resolución nueva.
        out.push(action);
      }
    }
    return out;
  }

  private async assertEnabled(tenantId: string) {
    if (!(await this.settings.isEnabled(tenantId))) {
      throw new ForbiddenException(
        'El asistente de voz está desactivado en este taller',
      );
    }
  }

  /**
   * Valida la entrada: o texto o audio. El audio se comprueba (tamaño, tipo y firma) y, si es
   * válido, se exige un STT de nube efectivo con clave (400 con lo que falta). No consume cupo.
   */
  private async readInput(
    tenantId: string,
    text: string | undefined,
    file: UploadedAudio | undefined,
    source?: 'TEXT' | 'VOICE_BROWSER',
  ): Promise<DraftInput> {
    const clean = text?.trim() ?? '';
    if (file) {
      if (clean)
        throw new BadRequestException('Envía el audio o el texto, no los dos');
      const audio = validateAudio(file);
      return {
        kind: 'audio',
        audio,
        stt: await this.transcriber.resolveCloud(tenantId),
      };
    }
    if (!clean)
      throw new BadRequestException('Escribe o dicta lo que necesitas');
    return { kind: 'text', text: clean, browser: source === 'VOICE_BROWSER' };
  }

  /** El texto de la petición: el escrito, o la transcripción del audio (≤ 2.000 caracteres). */
  private async textOf(
    tenantId: string,
    input: DraftInput,
  ): Promise<{
    text: string;
    source: 'TEXT' | 'VOICE_BROWSER' | 'VOICE_CLOUD';
    sttProvider: VoiceSttProvider | null;
  }> {
    if (input.kind === 'text')
      return input.browser
        ? { text: input.text, source: 'VOICE_BROWSER', sttProvider: 'BROWSER' }
        : { text: input.text, source: 'TEXT', sttProvider: null };
    return {
      text: await this.transcriber.transcribe(tenantId, input.stt, input.audio),
      source: 'VOICE_CLOUD',
      sttProvider: input.stt.provider,
    };
  }

  /** Reserva cupo del limitador (429) y lo libera siempre al terminar. */
  private async withQuota<T>(
    tenantId: string,
    actor: ActorContext,
    run: () => Promise<T>,
  ): Promise<T> {
    const release = this.limiter.acquire(tenantId, actor.userId);
    try {
      return await run();
    } finally {
      release();
    }
  }

  /**
   * Interpreta un texto y resuelve sus acciones contra el taller. Lo usan `create` y `redictate`
   * (con `options.previous` para pasar el borrador anterior como pistas).
   */
  private async interpretAndResolve(
    tenantId: string,
    actor: ActorContext,
    text: string,
    contextWorkOrderId: string | null,
    options?: InterpretOptions,
  ): Promise<{ interpretation: Interpretation; actions: AssistantActionV1[] }> {
    const interpretation = await this.interpreter.interpret(
      tenantId,
      text,
      options,
    );
    const actions: AssistantActionV1[] = [];
    for (const [index, item] of interpretation.actions.entries())
      actions.push(
        await this.buildAction(
          tenantId,
          actor,
          `a${index + 1}`,
          item,
          contextWorkOrderId,
        ),
      );
    return { interpretation, actions };
  }

  private async buildAction(
    tenantId: string,
    actor: ActorContext,
    key: string,
    item: InterpretedAction,
    contextWorkOrderId: string | null,
  ): Promise<AssistantActionV1> {
    const base: AssistantActionV1 = {
      key,
      type: item.type,
      status: 'BLOCKED',
      blockedReason: null,
      input: item.input,
      resolved: {},
      doubts: [],
      warnings: [],
      result: null,
      error: null,
      ...(item.spans ? { spans: item.spans } : {}),
    };
    const policy = policyFor(
      item.type,
      actor.role,
      this.appliers.implementedTypes(),
    );
    if (policy.mode === 'BLOCKED')
      return { ...base, blockedReason: policy.reason };
    const opts = { contextWorkOrderId };
    let outcome: ResolutionOutcome;
    switch (item.type) {
      case 'CLOCK_START':
        outcome = await this.resolver.resolveClockStart(
          tenantId,
          actor,
          item.input,
          opts,
        );
        break;
      case 'CLOCK_STOP':
        outcome = await this.resolver.resolveClockStop(
          tenantId,
          actor,
          item.input,
        );
        break;
      case 'ADD_LABOR':
        outcome = await this.resolver.resolveAddLabor(
          tenantId,
          actor,
          item.input as LaborInput,
          // D-103: la MO de un mecánico se le asigna a él.
          {
            ...opts,
            mechanicId: actor.role === Role.MECHANIC ? actor.userId : null,
          },
        );
        break;
      case 'ADD_MATERIAL':
        outcome = await this.resolver.resolveAddMaterial(
          tenantId,
          actor,
          item.input as MaterialInput,
          opts,
        );
        break;
      case 'CREATE_WORK_ORDER':
        outcome = await this.resolver.resolveCreateWorkOrder(
          tenantId,
          actor,
          item.input as CreateWorkOrderInput,
        );
        break;
      case 'CREATE_APPOINTMENT':
        outcome = await this.resolver.resolveCreateAppointment(
          tenantId,
          actor,
          item.input as CreateAppointmentInput,
          opts,
        );
        break;
      case 'RESCHEDULE_APPOINTMENT':
      case 'SET_APPOINTMENT_STATUS':
      case 'ADD_APPOINTMENT_JOBS':
      case 'ASSIGN_APPOINTMENT_MECHANIC':
        outcome = await this.resolver.resolveExistingAppointment(
          tenantId,
          actor,
          item.type,
          item.input as ExistingAppointmentInput,
          opts,
        );
        break;
    }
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
        include: AUTHOR_INCLUDE,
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
    return this.toResponse(
      await this.findVisible(tenantId, actor, id, AUTHOR_INCLUDE),
    );
  }

  /** Borrador vivo del taller; el autor o un administrador lo ven, el resto recibe 404. */
  private async findVisible(
    tenantId: string,
    actor: ActorContext,
    id: string,
    include?: typeof AUTHOR_INCLUDE,
  ): Promise<DraftWithAuthor> {
    const row = await this.prisma.assistantDraft.findFirst({
      where: TenantPrisma.where(tenantId, {
        id,
        expiresAt: { gt: new Date() },
      }),
      ...(include ? { include } : {}),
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
      // `patched` recuerda qué campos corrigió el usuario (marca `edited` de `entities`).
      const touched = Object.entries(patch.resolved)
        .filter(([, value]) => value !== undefined)
        .map(([key]) => key);
      let next = {
        ...this.withOutcome(current, outcome),
        patched: [...new Set([...(current.patched ?? []), ...touched])],
      };
      // D-098: un borrador se refiere a una sola OT. Cambiar una acción a otra OT mientras
      // otras acciones apuntan a una distinta se rechaza (no se propaga: sería cambiar en
      // silencio lo que el usuario no ha tocado).
      const newOrder = next.resolved.workOrderId;
      if (
        typeof newOrder === 'string' &&
        actions.some(
          (a, i) =>
            i !== index &&
            typeof a.resolved.workOrderId === 'string' &&
            a.resolved.workOrderId !== newOrder,
        )
      )
        throw new BadRequestException('Un borrador se refiere a una sola OT');
      // Un administrador que corrige algo ya pendiente lo deja pendiente (no listo): `approve` lo aplicará.
      if (
        row.status === 'PENDING_APPROVAL' &&
        APPROVAL_TYPES.has(current.type) &&
        next.status === 'READY'
      )
        next = { ...next, status: 'PENDING_APPROVAL' };
      actions = actions.map((a, i) =>
        i !== index
          ? a
          : policy.mode === 'BLOCKED'
            ? { ...next, status: 'BLOCKED', blockedReason: policy.reason }
            : next,
      );
    }

    // D-230: otro texto deja desfasadas las posiciones guardadas; sin ellas, los datos salen
    // `INFERRED`. Este camino no reinterpreta (el frontend corrige el texto con un borrador nuevo).
    const transcriptChanged =
      dto.transcript !== undefined && dto.transcript.trim() !== row.transcript;
    if (transcriptChanged) actions = actions.map((a) => ({ ...a, spans: {} }));

    const { count } = await this.prisma.assistantDraft.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: row.id,
        revision: row.revision,
        status: row.status,
      }),
      data: {
        ...(dto.actions || transcriptChanged
          ? {
              actions: actions as unknown as Prisma.InputJsonValue,
              ...(dto.actions
                ? { workOrderId: this.primaryWorkOrderId(actions) }
                : {}),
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

    // Lo que aplica el propio autor se aplica ya; lo que necesita aprobación pasa a la bandeja
    // solo si todo lo del autor se aplicó: un borrador abierto nunca tiene acciones pendientes.
    const ctx = this.applyContext(tenantId, actor, row.id);
    const needsApproval = (a: AssistantActionV1) =>
      !SETTLED.includes(a.status) &&
      policyFor(a.type, actor.role, implemented).mode === 'APPROVAL';
    const orderId = this.primaryWorkOrderId(actions);
    actions = await this.mapActions(actions, async (action) =>
      SETTLED.includes(action.status) || needsApproval(action)
        ? action
        : this.applyOne(ctx, action, orderId),
    );
    const failed = actions.some((a) => a.status === 'FAILED');
    actions = actions.map((a) => {
      if (!needsApproval(a)) return a;
      return failed
        ? { ...a, status: 'READY' as const, error: null }
        : { ...a, status: 'PENDING_APPROVAL' as const, error: null };
    });

    const now = new Date();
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
    if (status === AssistantDraftStatus.PENDING_APPROVAL)
      await this.notifyApprovalPending(tenantId);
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

    const current = this.readActions(row);
    const toApprove = (a: AssistantActionV1) =>
      APPROVAL_TYPES.has(a.type) &&
      (a.status === 'PENDING_APPROVAL' || a.status === 'FAILED');
    if (
      current.some(
        (a) => APPROVAL_TYPES.has(a.type) && a.status === 'NEEDS_INPUT',
      )
    )
      throw new BadRequestException('Hay acciones con dudas por resolver');
    if (!current.some(toApprove))
      throw new ConflictException('No hay acciones pendientes de aprobar');

    const revision = await this.claim(tenantId, row, [
      AssistantDraftStatus.PENDING_APPROVAL,
    ]);
    // Se aplica con la identidad y el rol del administrador que aprueba, solo lo que necesita
    // aprobación (nunca fichajes). Aplicar no llama a la IA: se aprueba aunque el taller haya perdido la feature.
    const ctx = this.applyContext(tenantId, actor, row.id);
    const orderId = this.primaryWorkOrderId(current);
    const actions = await this.mapActions(current, async (action) =>
      toApprove(action) ? this.applyOne(ctx, action, orderId) : action,
    );

    const now = new Date();
    const status = actions.some((a) => !SETTLED.includes(a.status))
      ? AssistantDraftStatus.PENDING_APPROVAL
      : AssistantDraftStatus.APPLIED;
    await this.persistOutcome(tenantId, row.id, revision, {
      actions,
      status,
      approvedByUserId: actor.userId,
      approvedAt: now,
      ...(status === 'APPLIED' ? { appliedAt: now } : {}),
    });
    // Si queda algo pendiente (fallo parcial) no se avisa al autor: aún no hay resultado.
    if (status === AssistantDraftStatus.APPLIED)
      this.notifyResult(tenantId, row.authorUserId, 'APPROVED');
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
    this.notifyResult(tenantId, row.authorUserId, 'REJECTED');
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
    draftOrderId: string | null,
  ): Promise<AssistantActionV1> {
    // D-098: todas las acciones con OT apuntan a la del borrador; si no casan, no se aplican.
    const own = action.resolved.workOrderId;
    if (typeof own === 'string' && draftOrderId && own !== draftOrderId)
      return {
        ...action,
        status: 'FAILED',
        result: null,
        error: 'Un borrador se refiere a una sola OT',
      };
    const applier: ActionApplier | undefined = this.appliers.get(action.type);
    if (!applier)
      return {
        ...action,
        status: 'FAILED',
        error: 'Esta acción todavía no está disponible',
      };
    // Lo que la acción encole y luego se deshaga (falla) no se avisa.
    const pushMark = this.push?.mark() ?? 0;
    try {
      const result = await applier.apply(ctx, action);
      return { ...action, status: 'APPLIED', result, error: null };
    } catch (error) {
      this.push?.discardSince(pushMark);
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

  // ---------------------------------------------------------------- avisos push

  /** Borrador pendiente de aprobación: avisa a los administradores (el autor lo quita `flush`). */
  private async notifyApprovalPending(tenantId: string) {
    if (!this.push?.enabled) return;
    try {
      const admins = await this.prisma.user.findMany({
        where: TenantPrisma.where(tenantId, {
          role: { in: [Role.ADMIN, Role.SUPERADMIN] },
        }),
        select: { id: true },
      });
      this.push.enqueue({
        tenantId,
        kind: PushKind.ASSISTANT_APPROVAL_PENDING,
        recipientUserIds: admins.map((u) => u.id),
      });
    } catch {
      // Un aviso nunca tumba la confirmación (ya está guardada).
      this.logger.warn('No se pudo preparar el aviso de aprobación pendiente');
    }
  }

  /** Resultado de la aprobación o el rechazo: avisa al autor del borrador. */
  private notifyResult(
    tenantId: string,
    authorUserId: string,
    outcome: 'APPROVED' | 'REJECTED',
  ) {
    this.push?.enqueue({
      tenantId,
      kind: PushKind.ASSISTANT_RESULT,
      recipientUserIds: [authorUserId],
      target: { outcome },
    });
  }

  // ---------------------------------------------------------------- utilidades

  private async reload(tenantId: string, id: string) {
    const row = await this.prisma.assistantDraft.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!row) throw new NotFoundException('El borrador no existe');
    return this.toResponse(row);
  }

  /** Un borrador con datos guardados corruptos no tumba la respuesta (ni la bandeja): sin `entities`. */
  private safeEntities(action: AssistantActionV1, transcript: string) {
    try {
      return buildEntities(action, transcript);
    } catch (error) {
      this.logger.warn(
        `Acción ${action.key}: no se pudieron calcular sus datos (${error instanceof Error ? error.name : 'error'})`,
      );
      return [];
    }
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

  /**
   * La fila con `notice` y `notUnderstood`. Se guardan al crear; solo un borrador antiguo
   * (de antes de guardarlos) sin acciones los deriva del texto, como hacía T-0018a.
   */
  private toResponse(row: DraftWithAuthor) {
    const actions = this.readActions(row);
    const stored = row.notUnderstood ?? [];
    const legacy = actions.length === 0 && stored.length === 0 && !row.notice;
    const notice = legacy
      ? parseClockCommand(row.transcript).mentionsAiActions
        ? NOTICE_NOT_IN_PLAN
        : NOTICE_ONLY_CLOCKS
      : (row.notice ?? null);
    return {
      id: row.id,
      status: row.status,
      source: row.source,
      sttProvider: row.sttProvider ?? null,
      usedAi: row.usedAi,
      authorUserId: row.authorUserId,
      authorRole: row.authorRole,
      // Solo en la lista y el detalle (bandeja de aprobación); null en el resto de respuestas.
      authorName: row.author
        ? row.author.displayName?.trim() || row.author.email || null
        : null,
      transcript: row.transcript,
      contextWorkOrderId: row.contextWorkOrderId,
      workOrderId: row.workOrderId,
      // `spans` y `patched` son internos: el cliente recibe `entities`, calculadas en cada lectura.
      actions: actions.map((action) => {
        const visible: Partial<AssistantActionV1> = { ...action };
        delete visible.spans;
        delete visible.patched;
        return {
          ...(visible as Omit<AssistantActionV1, 'spans' | 'patched'>),
          entities: this.safeEntities(action, row.transcript),
        };
      }),
      notice,
      notUnderstood: legacy ? [row.transcript] : stored,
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
  }
}
