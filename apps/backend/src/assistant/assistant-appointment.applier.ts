import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EstimateSource } from '@prisma/client';
import { AppointmentsService } from '../appointments/appointments.service';
import {
  AppointmentJobInputDto,
  CreateAppointmentDto,
} from '../appointments/dto/create-appointment.dto';
import { CapacityService } from '../capacity/capacity.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { WorkSlotInputDto } from '../work-slots/dto/work-slots.dto';
import {
  ActionApplier,
  ApplyContext,
  AssistantApplierRegistry,
} from './assistant-applier.registry';
import { todayInZone } from '../common/time/zoned-time';
import { isValidDateOnly, splitConflicts } from './lib/appointment-slots';
import { AssistantActionV1 } from './lib/assistant.types';
import { normalizePlate } from './lib/spoken-plate';

const MIN_SLOT_MINUTES = 5;

const text = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;

/**
 * Applier de `CREATE_APPOINTMENT`: crea la cita con `AppointmentsService.create` (el mismo
 * servicio de la agenda manual) con el usuario del JWT. Antes vuelve a comprobar el hueco.
 *
 * Criterio: bloqueo (taller cerrado, fuera de horario, varios días) → falla; y cualquier aviso
 * cuyo código no estuviera ya en `resolved.acceptedConflicts` (los que se mostraron al confirmar:
 * mecánico u elevador ocupado, capacidad llena…) significa que el hueco cambió → falla. Un aviso ya
 * aceptado no vuelve a frenar. La acción queda `FAILED` con el motivo y se puede pedir otro hueco
 * con `refreshSlots`. Se registra solo en el registro de appliers al crearse.
 */
@Injectable()
export class AssistantAppointmentApplier implements ActionApplier {
  constructor(
    registry: AssistantApplierRegistry,
    private readonly prisma: PrismaService,
    private readonly appointments: AppointmentsService,
    private readonly capacity: CapacityService,
  ) {
    registry.register('CREATE_APPOINTMENT', this);
  }

  async apply(
    ctx: ApplyContext,
    action: AssistantActionV1,
  ): Promise<Record<string, unknown>> {
    // Idempotente: una acción ya aplicada no crea otra cita.
    const done = action.result?.appointmentId;
    if (typeof done === 'string' && action.result) return action.result;

    const r = action.resolved;
    const slot = r.slot as Record<string, unknown> | null | undefined;
    // Cita de día sin hora: `startAt` nulo y `scheduledDate` con el día (D-215).
    const scheduledDate =
      slot && !slot.startAt ? text(slot.scheduledDate) : null;
    const startAt = new Date(String(slot?.startAt ?? ''));
    if (!slot || (!scheduledDate && Number.isNaN(startAt.getTime())))
      throw new BadRequestException('Falta elegir el hueco de la cita');
    if (scheduledDate) {
      if (!isValidDateOnly(scheduledDate))
        throw new BadRequestException('El día de la cita no es válido');
      if (text(slot.bayId))
        throw new BadRequestException(
          'Una cita de día sin hora no lleva elevador',
        );
    } else if (startAt.getTime() <= Date.now())
      throw new ConflictException(
        'La hora de la cita ya ha pasado: busca otro hueco',
      );

    const rawJobs = Array.isArray(r.jobs)
      ? (r.jobs as Record<string, unknown>[])
      : [];
    if (rawJobs.length === 0)
      throw new BadRequestException('Falta al menos un trabajo en la cita');
    const jobs = rawJobs.map((j, position) => {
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
      const source = j.source as string | null;
      const confidence = j.confidence;
      return Object.assign(new AppointmentJobInputDto(), {
        name,
        durationMinutes: minutes,
        position,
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
    const durationMinutes = Math.max(
      MIN_SLOT_MINUTES,
      jobs.reduce((sum, j) => sum + j.durationMinutes, 0),
    );
    const mechanicId = text(slot.mechanicId);
    const bayId = text(slot.bayId);
    const requiresBay = jobs.some((j) => j.requiresBay);
    const label = text(slot.label);

    // Dueño: el vehículo del taller en este momento (hereda su cliente) o matrícula temporal.
    const vehicleId = text(r.vehicleId);
    const workOrderId = text(r.workOrderId);
    let owner: Partial<CreateAppointmentDto>;
    if (vehicleId) {
      const vehicle = await this.prisma.vehicle.findFirst({
        where: TenantPrisma.where(ctx.tenantId, { id: vehicleId }),
        select: { id: true, customerId: true },
      });
      if (!vehicle) throw new NotFoundException('El vehículo ya no existe');
      owner = { vehicleId: vehicle.id, customerId: vehicle.customerId };
    } else {
      const plate = text(r.vehiclePlateText);
      if (plate ? normalizePlate(plate).length < 2 : !workOrderId)
        throw new BadRequestException(
          'Falta el vehículo o la matrícula de la cita',
        );
      owner = {
        ...(plate ? { vehiclePlateText: plate } : {}),
        ...(text(r.vehicleBrandText)
          ? { vehicleBrandText: text(r.vehicleBrandText)! }
          : {}),
        ...(text(r.vehicleModelText)
          ? { vehicleModelText: text(r.vehicleModelText)! }
          : {}),
        ...(text(r.customerContactName)
          ? { customerContactName: text(r.customerContactName)! }
          : {}),
        ...(text(r.customerContactPhone)
          ? { customerContactPhone: text(r.customerContactPhone)! }
          : {}),
      };
    }

    // Mecánico y elevador del hueco: los del taller (misma fuente que la resolución), por si el
    // borrador se ha alterado. `AppointmentsService.create` lo vuelve a validar al crear la franja.
    const res =
      mechanicId || bayId || scheduledDate
        ? await this.capacity.getResources(ctx.tenantId)
        : null;
    if (res) {
      if (mechanicId && !res.mechanics.some((m) => m.id === mechanicId))
        throw new ConflictException(
          'El mecánico del hueco ya no está disponible: busca otro hueco',
        );
      if (bayId && !res.bays.some((b) => b.id === bayId))
        throw new ConflictException(
          'El elevador del hueco ya no está disponible: busca otro hueco',
        );
    }

    // El hueco (o el día) puede haber cambiado desde que se eligió.
    const conflicts = scheduledDate
      ? await this.checkDay(
          ctx.tenantId,
          scheduledDate,
          res!.timeZone,
          durationMinutes,
          mechanicId,
          label,
        )
      : ((
          await this.capacity.checkPlacements(ctx.tenantId, [
            {
              key: 'cita',
              startAt,
              durationMinutes,
              mechanicId,
              bayId,
              requiresBay,
              label,
            },
          ])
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

    const notes = text(r.notes);
    const created = await this.appointments.create(
      ctx.tenantId,
      ctx.userId,
      Object.assign(new CreateAppointmentDto(), {
        ...owner,
        ...(workOrderId ? { workOrderId } : {}),
        ...(notes ? { notes } : {}),
        jobs,
        slots: [
          Object.assign(
            new WorkSlotInputDto(),
            scheduledDate
              ? {
                  label: label ?? jobs[0].name,
                  durationMinutes,
                  scheduledDate,
                  mechanicId,
                  requiresBay,
                }
              : {
                  label: label ?? jobs[0].name,
                  durationMinutes,
                  startAt: startAt.toISOString(),
                  mechanicId,
                  bayId,
                  requiresBay,
                },
          ),
        ],
      }),
    );
    return scheduledDate
      ? { appointmentId: created.id, startAt: null, scheduledDate }
      : { appointmentId: created.id, startAt: startAt.toISOString() };
  }

  /**
   * Avisos del día (`checkDayOnly`) tras comprobar que no ha pasado: la hora del día en la zona
   * del taller, no la del servidor.
   */
  private async checkDay(
    tenantId: string,
    date: string,
    timeZone: string,
    durationMinutes: number,
    mechanicId: string | null,
    label: string | null,
  ) {
    if (date < todayInZone(timeZone))
      throw new ConflictException(
        'El día de la cita ya ha pasado: elige otro día',
      );
    const { items } = await this.capacity.checkDayOnly(tenantId, [
      { key: 'cita', date, durationMinutes, mechanicId, label },
    ]);
    return items[0]?.conflicts ?? [];
  }
}
