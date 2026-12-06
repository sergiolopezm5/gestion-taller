import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  dbToDateOnly,
  utcRangeForLocalDate,
  todayInZone,
  zonedToUtc,
} from '../common/time/zoned-time';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  AppointmentActionType,
  SettableStatus,
  SpokenTarget,
  appointmentLabel,
  eligibleStatuses,
  ineligibleReason,
  matchesTargetTime,
  targetDateRange,
} from './lib/appointment-target';
import { AssistantDoubt } from './lib/assistant.types';
import {
  formatPlate,
  plateContainsDigits,
  platesEqual,
  plateSearchKeys,
} from './lib/spoken-plate';

/** Lo que de una cita sale hacia el cliente en `resolved` (sin datos del cliente final). */
export interface AppointmentRef {
  id: string;
  startAt: string;
  endAt: string;
  /** `AAAA-MM-DD` si la cita es de día sin hora (su `startAt` son las 00:00 del taller); si no, null. */
  scheduledDate: string | null;
  status: string;
  title: string;
  /** Matrícula formateada (vehículo del taller o texto temporal), o null. */
  plate: string | null;
  workOrderId: string | null;
  label: string;
}

export interface LocateParams {
  type: AppointmentActionType;
  /** Solo `SET_APPOINTMENT_STATUS`: el estado pedido (decide qué citas son elegibles). */
  newStatus?: SettableStatus | null;
  plateHint?: string | null;
  digitsHint?: string | null;
  target?: SpokenTarget | null;
  contextWorkOrderId?: string | null;
  /** Cita elegida por el cliente. `kept`: venía de una resolución anterior (si ya no vale, se descarta). */
  chosen?: { id: string; kept: boolean };
  timeZone: string;
  now: Date;
}

export interface TargetResolution {
  /** La cita identificada, o null si falta elegir o está bloqueado. */
  appointment: AppointmentRef | null;
  /** Las citas que se ofrecen en la duda (vacío si hay una sola identificada). */
  candidates: AppointmentRef[];
  doubts: AssistantDoubt[];
  warnings: string[];
  blockedReason: string | null;
}

const MAX_ROWS = 200;
const MAX_OPTIONS = 10;

const SELECT = {
  id: true,
  startAt: true,
  endAt: true,
  scheduledDate: true,
  status: true,
  title: true,
  vehiclePlateText: true,
  workOrderId: true,
  vehicle: { select: { plate: true } },
} as const;

interface Row {
  id: string;
  startAt: Date;
  endAt: Date;
  scheduledDate: Date | null;
  status: string;
  title: string;
  vehiclePlateText: string | null;
  workOrderId: string | null;
  vehicle: { plate: string } | null;
}

interface Query {
  plate: string | null;
  digits: string | null;
  range: { from: string; to: string } | null;
  workOrderId?: string | null;
}

/**
 * Localiza la cita sobre la que actúa una acción (T-0024). Toda consulta lleva el `tenantId`.
 * Candidatas: citas desde el principio de hoy (zona del taller) cuyo estado sirve a la acción,
 * por matrícula (normalizada a los dos lados: vehículo del taller o texto temporal) y/o por el
 * día y hora dictados. Una → identificada; varias → duda `MULTIPLE`; ninguna → bloqueo con
 * motivo, salvo que haya otras citas que ofrecer (nunca se elige sola una que no encaja).
 */
export class AppointmentTargetLocator {
  constructor(private readonly prisma: PrismaService) {}

  async locate(tenantId: string, p: LocateParams): Promise<TargetResolution> {
    const plate = p.plateHint || null;
    const digits = plate ? null : p.digitsHint || null;
    const range = targetDateRange(p.target ?? null, p.now, p.timeZone);
    const time = p.target?.time ?? null;
    const hasHint = !!plate || !!digits || !!range || !!time;
    const statuses = eligibleStatuses(p.type, p.newStatus ?? null);
    const ctx = p.contextWorkOrderId || null;

    if (!hasHint && !ctx)
      return this.missing('Indica la matrícula o el día de la cita', p.chosen);

    const full: Query = {
      plate,
      digits,
      range,
      workOrderId: hasHint ? null : ctx,
    };
    const fetch = async (q: Query, useTime: boolean) =>
      (await this.query(tenantId, p, q)).filter(
        // Una hora dictada no casa con una cita sin hora (sus 00:00 son un artificio).
        (r) =>
          !useTime ||
          !time ||
          (!r.scheduledDate && matchesTargetTime(time, r.startAt, p.timeZone)),
      );

    const all = await fetch(full, true);
    let eligible = all.filter((r) => statuses.includes(r.status));
    // Dictado desde la ficha de una OT: sus citas de continuación mandan.
    if (ctx && eligible.some((r) => r.workOrderId === ctx))
      eligible = eligible.filter((r) => r.workOrderId === ctx);

    if (eligible.length > 0) return this.fromEligible(eligible, p);

    if (all.length > 0)
      return this.blocked(
        ineligibleReason(
          p.type,
          p.newStatus ?? null,
          all.map((r) => r.status),
        ),
        p.chosen,
      );

    // Sin citas con todo lo dictado: se ofrecen otras (siempre con duda, nunca solas).
    const label = plate ? `la ${formatPlate(plate)}` : null;
    // Una hora dictada no casa sola con una cita sin hora: si es lo único que hay, se pregunta.
    if (time) {
      const withoutTime = (await fetch(full, false)).filter(
        (r) => !!r.scheduledDate && statuses.includes(r.status),
      );
      if (withoutTime.length > 0)
        return this.offer(
          withoutTime,
          p,
          'Esa cita no tiene hora. ¿Es alguna de estas?',
        );
    }
    if ((plate || digits) && (range || time)) {
      const byPlate = (
        await fetch({ plate, digits, range: null }, false)
      ).filter((r) => statuses.includes(r.status));
      if (byPlate.length > 0)
        return this.offer(
          byPlate,
          p,
          `No hay ninguna cita ${label ? `de ${label}` : 'con esa matrícula'} en ese momento. Estas son las que tiene`,
        );
    }
    if (plate && (range || time)) {
      const plateAny = await fetch({ plate, digits: null, range: null }, false);
      if (plateAny.length === 0) {
        const dayRows = (
          await fetch({ plate: null, digits: null, range }, true)
        ).filter((r) => statuses.includes(r.status));
        if (dayRows.length > 0)
          return this.offer(
            dayRows,
            p,
            `No encuentro citas de ${label}. Estas son las de ese momento`,
          );
      }
    }
    return this.blocked(
      plate
        ? `No encuentro ninguna cita pendiente de ${label}`
        : digits
          ? `No encuentro ninguna cita pendiente con la matrícula que acaba en ${digits}`
          : hasHint
            ? 'No encuentro ninguna cita pendiente en ese momento'
            : 'Esta orden no tiene citas pendientes',
      p.chosen,
    );
  }

  // ------------------------------------------------------------------ resultados

  private ref(row: Row, p: LocateParams): AppointmentRef {
    const plate = row.vehicle?.plate ?? row.vehiclePlateText ?? null;
    const scheduledDate = row.scheduledDate
      ? dbToDateOnly(row.scheduledDate)
      : null;
    return {
      id: row.id,
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
      scheduledDate,
      status: row.status,
      title: row.title,
      plate: plate ? formatPlate(plate) : null,
      workOrderId: row.workOrderId,
      label: appointmentLabel({
        startAt: row.startAt,
        scheduledDate,
        timeZone: p.timeZone,
        plate,
        title: row.title,
        status: row.status,
      }),
    };
  }

  /** Una elegible → esa. Varias → duda `MULTIPLE` (si el cliente ya eligió una de ellas, esa). */
  private fromEligible(rows: Row[], p: LocateParams): TargetResolution {
    const refs = rows.slice(0, MAX_OPTIONS).map((r) => this.ref(r, p));
    const picked = this.pick(refs, p.chosen);
    if (picked) return this.found(picked, refs);
    if (refs.length === 1 && (!p.chosen || p.chosen.kept))
      return this.found(refs[0], refs);
    return this.doubt(
      refs,
      rows.length > MAX_OPTIONS
        ? `Hay ${rows.length} citas: indica el día o la hora para afinar`
        : undefined,
    );
  }

  /** Citas que no encajan del todo con lo dictado: siempre se pregunta, aunque sea una sola. */
  private offer(
    rows: Row[],
    p: LocateParams,
    message: string,
  ): TargetResolution {
    const refs = rows.slice(0, MAX_OPTIONS).map((r) => this.ref(r, p));
    const picked = this.pick(refs, p.chosen);
    if (picked) return this.found(picked, refs);
    return this.doubt(refs, message);
  }

  /**
   * La cita elegida por el cliente debe estar entre las candidatas que se acaban de calcular
   * (mismo tenant y mismos filtros): un id de otro tenant o que no era elegible → 400 sin
   * guardar nada. Si venía de una resolución anterior (`kept`) y ya no vale, se descarta.
   */
  private pick(
    refs: AppointmentRef[],
    chosen: LocateParams['chosen'],
  ): AppointmentRef | null {
    if (!chosen) return null;
    const hit = refs.find((r) => r.id === chosen.id);
    if (hit) return hit;
    if (!chosen.kept)
      throw new BadRequestException(
        'La cita indicada no es una de las candidatas para esta acción',
      );
    return null;
  }

  /**
   * Cita identificada. Si salió de entre varias, se conservan las candidatas con una duda
   * `CHOICE` (la elegida por defecto) para que el cliente pueda cambiarla.
   */
  private found(
    appointment: AppointmentRef,
    pool: AppointmentRef[],
  ): TargetResolution {
    const several = pool.length > 1;
    return {
      appointment,
      candidates: several ? pool : [],
      doubts: several
        ? [
            {
              field: 'appointmentId',
              kind: 'CHOICE',
              options: pool.map((r) => ({ id: r.id, label: r.label })),
              defaultOptionId: appointment.id,
            },
          ]
        : [],
      warnings: [],
      blockedReason: null,
    };
  }

  private doubt(refs: AppointmentRef[], message?: string): TargetResolution {
    return {
      appointment: null,
      candidates: refs,
      doubts: [
        {
          field: 'appointmentId',
          kind: 'MULTIPLE',
          options: refs.map((r) => ({ id: r.id, label: r.label })),
          ...(message ? { message } : {}),
        },
      ],
      warnings: [],
      blockedReason: null,
    };
  }

  private missing(
    message: string,
    chosen: LocateParams['chosen'],
  ): TargetResolution {
    // Sin pistas no hay candidatas: un id elegido a mano no puede validarse.
    if (chosen && !chosen.kept)
      throw new BadRequestException(
        'La cita indicada no es una de las candidatas para esta acción',
      );
    return {
      appointment: null,
      candidates: [],
      doubts: [{ field: 'appointmentId', kind: 'MISSING', message }],
      warnings: [],
      blockedReason: null,
    };
  }

  private blocked(
    reason: string,
    chosen: LocateParams['chosen'],
  ): TargetResolution {
    if (chosen && !chosen.kept)
      throw new BadRequestException(
        'La cita indicada no es una de las candidatas para esta acción',
      );
    return {
      appointment: null,
      candidates: [],
      doubts: [],
      warnings: [],
      blockedReason: reason,
    };
  }

  // ------------------------------------------------------------------ BD

  /** Citas del tenant desde el principio de hoy (hora del taller), de cualquier estado. */
  private async query(
    tenantId: string,
    p: LocateParams,
    q: Query,
  ): Promise<Row[]> {
    const todayStart = zonedToUtc(
      todayInZone(p.timeZone, p.now),
      0,
      p.timeZone,
    );
    const lower = q.range
      ? new Date(
          Math.max(
            utcRangeForLocalDate(q.range.from, p.timeZone).start.getTime(),
            todayStart.getTime(),
          ),
        )
      : todayStart;
    const startAt: Prisma.DateTimeFilter = { gte: lower };
    if (q.range)
      startAt.lt = utcRangeForLocalDate(q.range.to, p.timeZone).start;

    const where: Prisma.AppointmentWhereInput = { startAt };
    if (q.workOrderId) where.workOrderId = q.workOrderId;
    const insensitive = 'insensitive' as const;
    if (q.plate) {
      const keys = plateSearchKeys(q.plate);
      if (keys.length === 0) return [];
      where.OR = keys.flatMap((k) => [
        { vehicle: { plate: { contains: k, mode: insensitive } } },
        { vehiclePlateText: { contains: k, mode: insensitive } },
      ]);
    } else if (q.digits) {
      where.OR = [
        { vehicle: { plate: { contains: q.digits, mode: insensitive } } },
        { vehiclePlateText: { contains: q.digits, mode: insensitive } },
      ];
    }
    const rows = (await this.prisma.appointment.findMany({
      where: TenantPrisma.where(tenantId, where),
      select: SELECT,
      orderBy: { startAt: 'asc' },
      take: MAX_ROWS,
    })) as unknown as Row[];
    // La búsqueda en BD es por tramos: se confirma comparando normalizado a los dos lados.
    return rows.filter((r) => {
      const stored = [r.vehicle?.plate, r.vehiclePlateText];
      if (q.plate) return stored.some((s) => platesEqual(s, q.plate));
      if (q.digits)
        return stored.some((s) => plateContainsDigits(s, q.digits!));
      return true;
    });
  }
}
