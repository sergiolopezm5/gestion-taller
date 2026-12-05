import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentsService } from '../appointments/appointments.service';
import { AppointmentJobInputDto } from '../appointments/dto/create-appointment.dto';
import { CapacityService } from '../capacity/capacity.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { UpdateWorkSlotDto } from '../work-slots/dto/work-slots.dto';
import { WorkSlotsService } from '../work-slots/work-slots.service';
import {
  ActionApplier,
  ApplyContext,
  AssistantApplierRegistry,
} from './assistant-applier.registry';
import { UpdateAppointmentDto } from '../appointments/dto/update-appointment.dto';
import { dbToDateOnly, todayInZone } from '../common/time/zoned-time';
import { isValidDateOnly, splitConflicts } from './lib/appointment-slots';
import {
  RECEIVED_REASON,
  SettableStatus,
  asSettableStatus,
} from './lib/appointment-target';
import {
  VISIT_STARTED_REASON,
  VisitSlot,
  isStarted,
  mainVisit,
} from './lib/appointment-visits';
import { AssistantActionV1 } from './lib/assistant.types';
import { EstimateSource } from '@prisma/client';

const MIN_SLOT_MINUTES = 5;

const text = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;
const record = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
/** Día `AAAA-MM-DD` de una visita sin hora, o null. */
const dateOf = (v: { scheduledDate: Date | null }) =>
  v.scheduledDate ? dbToDateOnly(v.scheduledDate) : null;

interface CurrentAppointment {
  id: string;
  status: string;
  startAt: Date;
  jobs: {
    id: string;
    name: string;
    description: string | null;
    durationMinutes: number;
    position: number;
    requiresBay: boolean;
    estimateSource: EstimateSource;
    estimateConfidence: string | null;
  }[];
  slots: VisitSlot[];
}

/**
 * Applier de las cuatro acciones sobre citas existentes (T-0024). Aplica con los servicios de
 * la agenda (`setStatus`, `update`, `WorkSlotsService.update`), nunca borra, y antes de tocar
 * nada vuelve a leer la cita del tenant y la compara con lo resuelto (estado, `startAt` y visita
 * principal): si la movió, anuló o recibió otro usuario → 409 con el motivo y la acción queda
 * `FAILED` (se vuelve a resolver con `refreshSlots` o un `PATCH`). Idempotente con
 * `result.appointmentId`; además, si el cambio ya está hecho (reintento tras perder la
 * respuesta) devuelve el resultado sin repetirlo.
 */
@Injectable()
export class AssistantExistingAppointmentApplier implements ActionApplier {
  constructor(
    registry: AssistantApplierRegistry,
    private readonly prisma: PrismaService,
    private readonly appointments: AppointmentsService,
    private readonly workSlots: WorkSlotsService,
    private readonly capacity: CapacityService,
  ) {
    registry.register('SET_APPOINTMENT_STATUS', this);
    registry.register('RESCHEDULE_APPOINTMENT', this);
    registry.register('ADD_APPOINTMENT_JOBS', this);
    registry.register('ASSIGN_APPOINTMENT_MECHANIC', this);
  }

  async apply(
    ctx: ApplyContext,
    action: AssistantActionV1,
  ): Promise<Record<string, unknown>> {
    if (typeof action.result?.appointmentId === 'string') return action.result;

    const r = action.resolved;
    const appointmentId = text(r.appointmentId);
    if (!appointmentId) throw new BadRequestException('Falta elegir la cita');
    const current = (await this.prisma.appointment.findFirst({
      where: TenantPrisma.where(ctx.tenantId, { id: appointmentId }),
      select: {
        id: true,
        status: true,
        startAt: true,
        jobs: {
          select: {
            id: true,
            name: true,
            description: true,
            durationMinutes: true,
            position: true,
            requiresBay: true,
            estimateSource: true,
            estimateConfidence: true,
          },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        },
        slots: {
          select: {
            id: true,
            label: true,
            startAt: true,
            endAt: true,
            scheduledDate: true,
            durationMinutes: true,
            mechanicId: true,
            bayId: true,
            requiresBay: true,
            status: true,
          },
          orderBy: { startAt: 'asc' },
        },
      },
    })) as unknown as CurrentAppointment | null;
    if (!current) throw new NotFoundException('La cita ya no existe');

    switch (action.type) {
      case 'SET_APPOINTMENT_STATUS':
        return this.setStatus(ctx, r, current);
      case 'RESCHEDULE_APPOINTMENT':
        return this.reschedule(ctx, r, current);
      case 'ASSIGN_APPOINTMENT_MECHANIC':
        return this.assign(ctx, r, current);
      default:
        return this.addJobs(ctx, r, current);
    }
  }

  // ------------------------------------------------------------------ comunes

  /** Lo resuelto debe seguir siendo cierto: no recibida y misma fecha. */
  private assertUnchanged(
    r: Record<string, unknown>,
    current: CurrentAppointment,
  ) {
    if (current.status === 'COMPLETED')
      throw new ConflictException(RECEIVED_REASON);
    const was = record(r.appointment);
    if (was && typeof was.startAt === 'string') {
      if (new Date(was.startAt).getTime() !== current.startAt.getTime())
        throw new ConflictException(
          'La cita se ha movido desde que se dictó: vuelve a resolverla',
        );
    }
  }

  /** Zona del taller para ordenar las visitas y saber qué día es hoy. */
  private timeZone(tenantId: string) {
    return this.capacity.getTimeZone(tenantId);
  }

  private assertOpen(current: CurrentAppointment) {
    if (current.status === 'CANCELLED' || current.status === 'NO_SHOW')
      throw new ConflictException(
        'La cita está anulada: reactívala antes de cambiarla',
      );
  }

  /** La visita principal debe ser la resuelta (mismo id y misma hora). */
  private assertSameVisit(
    r: Record<string, unknown>,
    visit: VisitSlot | null,
  ): VisitSlot {
    const was = record(r.visit);
    if (!visit || !was || was.id !== visit.id)
      throw new ConflictException(
        'La visita de la cita ha cambiado: vuelve a resolverla',
      );
    if (isStarted(visit)) throw new ConflictException(VISIT_STARTED_REASON);
    if (
      (was.startAt ?? null) !== iso(visit.startAt) ||
      (was.scheduledDate ?? null) !== dateOf(visit)
    )
      throw new ConflictException(
        'La visita de la cita se ha movido desde que se dictó: vuelve a resolverla',
      );
    return visit;
  }

  private async verifyResources(
    tenantId: string,
    mechanicId: string | null,
    bayId: string | null,
  ) {
    if (!mechanicId && !bayId) return;
    const res = await this.capacity.getResources(tenantId);
    if (mechanicId && !res.mechanics.some((m) => m.id === mechanicId))
      throw new ConflictException(
        'El mecánico ya no está disponible: vuelve a elegirlo',
      );
    if (bayId && !res.bays.some((b) => b.id === bayId))
      throw new ConflictException(
        'El elevador del hueco ya no está disponible: busca otro hueco',
      );
  }

  // ------------------------------------------------------------------ estado

  private async setStatus(
    ctx: ApplyContext,
    r: Record<string, unknown>,
    current: CurrentAppointment,
  ) {
    const status: SettableStatus | null = asSettableStatus(r.newStatus);
    if (!status)
      throw new BadRequestException('Ese estado no se puede poner por voz');
    const result = { appointmentId: current.id, status };
    // Ya está como se pidió (otro usuario, o respuesta perdida): nada que repetir.
    if (current.status === status) return result;
    if (current.status === 'COMPLETED')
      throw new ConflictException(RECEIVED_REASON);
    if (text(r.previousStatus) && current.status !== r.previousStatus)
      throw new ConflictException(
        'La cita ha cambiado de estado desde que se dictó: vuelve a resolverla',
      );
    this.assertUnchanged(r, current);
    await this.appointments.setStatus(ctx.tenantId, current.id, status);
    return result;
  }

  // ------------------------------------------------------------------ mover

  private async reschedule(
    ctx: ApplyContext,
    r: Record<string, unknown>,
    current: CurrentAppointment,
  ) {
    const slot = record(r.slot);
    // Sin hora: `startAt` nulo y `scheduledDate` con el día (D-215).
    const scheduledDate =
      slot && !slot.startAt ? text(slot.scheduledDate) : null;
    const startAt = new Date(String(slot?.startAt ?? ''));
    if (!slot || (!scheduledDate && Number.isNaN(startAt.getTime())))
      throw new BadRequestException('Falta elegir el hueco de la cita');
    if (scheduledDate && !isValidDateOnly(scheduledDate))
      throw new BadRequestException('El día de la cita no es válido');
    if (scheduledDate && text(slot.bayId))
      throw new BadRequestException(
        'Una cita de día sin hora no lleva elevador',
      );
    const mechanicId = text(slot.mechanicId);
    const bayId = text(slot.bayId);
    const timeZone = await this.timeZone(ctx.tenantId);
    const visit = mainVisit(current.slots, timeZone);
    const result = (v: VisitSlot) => ({
      appointmentId: current.id,
      workSlotId: v.id,
      startAt: scheduledDate ? null : startAt.toISOString(),
      ...(scheduledDate ? { scheduledDate } : {}),
    });
    // Ya está ahí (respuesta perdida o la movió otro usuario a esa misma hora o ese día).
    if (
      visit &&
      (scheduledDate
        ? !visit.startAt && dateOf(visit) === scheduledDate
        : visit.startAt?.getTime() === startAt.getTime()) &&
      (visit.mechanicId ?? null) === mechanicId &&
      (current.status === 'SCHEDULED' || current.status === 'CONFIRMED')
    )
      return result(visit);

    this.assertUnchanged(r, current);
    this.assertOpen(current);
    const main = this.assertSameVisit(r, visit);
    if (
      scheduledDate
        ? scheduledDate < todayInZone(timeZone)
        : startAt.getTime() <= Date.now()
    )
      throw new ConflictException(
        scheduledDate
          ? 'El día de la cita ya ha pasado: elige otro día'
          : 'La hora de la cita ya ha pasado: busca otro hueco',
      );
    await this.verifyResources(ctx.tenantId, mechanicId, bayId);

    const conflicts = scheduledDate
      ? ((
          await this.capacity.checkDayOnly(ctx.tenantId, [
            {
              key: 'cita',
              slotId: main.id,
              date: scheduledDate,
              durationMinutes: Math.max(MIN_SLOT_MINUTES, main.durationMinutes),
              mechanicId,
              label: main.label,
            },
          ])
        ).items[0]?.conflicts ?? [])
      : ((
          await this.capacity.checkPlacements(
            ctx.tenantId,
            [
              {
                key: 'cita',
                slotId: main.id,
                startAt,
                durationMinutes: Math.max(
                  MIN_SLOT_MINUTES,
                  main.durationMinutes,
                ),
                mechanicId,
                bayId,
                requiresBay: main.requiresBay,
                label: main.label,
              },
            ],
            { excludeSlotIds: [main.id] },
          )
        ).items[0]?.conflicts ?? []);
    const { blocking, warnings } = splitConflicts(conflicts);
    const what = scheduledDate ? 'El día' : 'El hueco';
    if (blocking.length > 0)
      throw new ConflictException(
        `${what} ya no es posible: ${blocking[0].message}`,
      );
    const accepted = Array.isArray(r.acceptedConflicts)
      ? (r.acceptedConflicts as unknown[])
      : [];
    const fresh = warnings.find((c) => !accepted.includes(c.code));
    if (fresh)
      throw new ConflictException(`${what} se ha ocupado: ${fresh.message}`);

    // Dar hora (`startAt`) borra el día; quitarla (`scheduledDate`) borra hora y elevador.
    await this.workSlots.update(
      ctx.tenantId,
      main.id,
      Object.assign(new UpdateWorkSlotDto(), {
        ...(scheduledDate
          ? { scheduledDate }
          : {
              startAt: startAt.toISOString(),
              ...(bayId !== (main.bayId ?? null) ? { bayId } : {}),
            }),
        ...(mechanicId !== (main.mechanicId ?? null) ? { mechanicId } : {}),
      }),
    );
    return result(main);
  }

  // ------------------------------------------------------------------ mecánico

  private async assign(
    ctx: ApplyContext,
    r: Record<string, unknown>,
    current: CurrentAppointment,
  ) {
    const mechanicId = text(r.mechanicId);
    if (!mechanicId) throw new BadRequestException('Falta elegir el mecánico');
    const visit = mainVisit(current.slots, await this.timeZone(ctx.tenantId));
    const result = (v: VisitSlot) => ({
      appointmentId: current.id,
      workSlotId: v.id,
      mechanicId,
    });
    const was = record(r.visit);
    // Ya la tiene asignada y es la visita resuelta (el aviso «ya la tiene» no impide confirmar).
    if (
      visit &&
      visit.mechanicId === mechanicId &&
      was?.id === visit.id &&
      (current.status === 'SCHEDULED' || current.status === 'CONFIRMED')
    )
      return result(visit);

    this.assertUnchanged(r, current);
    this.assertOpen(current);
    const main = this.assertSameVisit(r, visit);
    await this.verifyResources(ctx.tenantId, mechanicId, null);

    if (main.startAt) {
      const { items } = await this.capacity.checkPlacements(
        ctx.tenantId,
        [
          {
            key: 'cita',
            slotId: main.id,
            startAt: main.startAt,
            durationMinutes: Math.max(MIN_SLOT_MINUTES, main.durationMinutes),
            mechanicId,
            bayId: main.bayId,
            requiresBay: main.requiresBay,
            label: main.label,
          },
        ],
        { excludeSlotIds: [main.id] },
      );
      const accepted = Array.isArray(r.acceptedConflicts)
        ? (r.acceptedConflicts as unknown[])
        : [];
      const fresh = (items[0]?.conflicts ?? []).find(
        (c) => !c.info && !accepted.includes(c.code),
      );
      if (fresh)
        throw new ConflictException(
          `El mecánico ya no está libre a esa hora: ${fresh.message}`,
        );
    } else if (main.scheduledDate) {
      // Visita sin hora: solo el día (cerrado, completo, mecánico ausente).
      const { items } = await this.capacity.checkDayOnly(ctx.tenantId, [
        {
          key: 'cita',
          slotId: main.id,
          date: dbToDateOnly(main.scheduledDate),
          durationMinutes: Math.max(MIN_SLOT_MINUTES, main.durationMinutes),
          mechanicId,
          label: main.label,
        },
      ]);
      const accepted = Array.isArray(r.acceptedConflicts)
        ? (r.acceptedConflicts as unknown[])
        : [];
      const fresh = (items[0]?.conflicts ?? []).find(
        (c) => !c.info && !accepted.includes(c.code),
      );
      if (fresh)
        throw new ConflictException(
          `El mecánico ya no está libre ese día: ${fresh.message}`,
        );
    }
    await this.workSlots.update(
      ctx.tenantId,
      main.id,
      Object.assign(new UpdateWorkSlotDto(), { mechanicId }),
    );
    return result(main);
  }

  // ------------------------------------------------------------------ trabajos

  /**
   * Igual que la agenda manual al editar solo los trabajos: `update` con `jobs` (los que ya
   * tiene con su `id` y todos sus campos, tal como están ahora, más los nuevos) y sin `slots`.
   */
  private async addJobs(
    ctx: ApplyContext,
    r: Record<string, unknown>,
    current: CurrentAppointment,
  ) {
    const raw = Array.isArray(r.jobs)
      ? (r.jobs as Record<string, unknown>[])
      : [];
    if (raw.length === 0)
      throw new BadRequestException('Falta al menos un trabajo que añadir');
    const added = raw.map((j) => {
      const name = text(j.name);
      const minutes = j.minutes;
      if (
        !name ||
        typeof minutes !== 'number' ||
        !Number.isInteger(minutes) ||
        minutes < 1
      )
        throw new BadRequestException(
          'Cada trabajo necesita minutos mayores que cero',
        );
      return { name, minutes, j };
    });
    const result = {
      appointmentId: current.id,
      addedJobs: added.length,
      jobCount: current.jobs.length,
    };

    // Los trabajos que tenía al dictar: si ya no son esos, o ya están los nuevos al final
    // (respuesta perdida tras aplicar), no se repite nada.
    const before = Array.isArray(r.existingJobIds)
      ? (r.existingJobIds as unknown[])
      : [];
    const ids = current.jobs.map((j) => j.id);
    const same =
      ids.length === before.length && ids.every((id, i) => id === before[i]);
    if (!same) {
      const tail = current.jobs.slice(before.length);
      const alreadyAdded =
        ids.length === before.length + added.length &&
        before.every((id, i) => id === ids[i]) &&
        tail.every((j, i) => j.name === added[i].name);
      if (alreadyAdded) return result;
      throw new ConflictException(
        'Los trabajos de la cita han cambiado desde que se dictó: vuelve a resolverla',
      );
    }
    this.assertUnchanged(r, current);
    this.assertOpen(current);
    result.jobCount = current.jobs.length + added.length;

    const maxPosition = current.jobs.reduce(
      (m, j) => Math.max(m, j.position),
      -1,
    );
    const existing = current.jobs.map((j) =>
      Object.assign(new AppointmentJobInputDto(), {
        id: j.id,
        name: j.name,
        description: j.description,
        durationMinutes: j.durationMinutes,
        position: j.position,
        requiresBay: j.requiresBay,
        estimateSource: j.estimateSource,
        ...(j.estimateConfidence === 'high' ||
        j.estimateConfidence === 'medium' ||
        j.estimateConfidence === 'low'
          ? { estimateConfidence: j.estimateConfidence }
          : {}),
      }),
    );
    const fresh = added.map(({ name, minutes, j }, i) => {
      const source = j.source as string | null;
      const confidence = j.confidence;
      return Object.assign(new AppointmentJobInputDto(), {
        name,
        durationMinutes: minutes,
        position: maxPosition + 1 + i,
        requiresBay: j.requiresBay === true,
        estimateSource:
          source === 'HISTORY' || source === 'AI' || source === 'TEMPLATE'
            ? EstimateSource[source]
            : EstimateSource.MANUAL,
        ...(confidence === 'high' ||
        confidence === 'medium' ||
        confidence === 'low'
          ? { estimateConfidence: confidence }
          : {}),
        ...(typeof j.estimateId === 'string'
          ? { estimateId: j.estimateId }
          : {}),
      });
    });
    await this.appointments.update(
      ctx.tenantId,
      current.id,
      Object.assign(new UpdateAppointmentDto(), {
        jobs: [...existing, ...fresh],
      }),
      ctx.userId,
    );
    return result;
  }
}
