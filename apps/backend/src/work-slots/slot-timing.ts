import { BadRequestException } from '@nestjs/common';
import { assertDateOnly } from '../common/time/zoned-time';

/** Cómo está situada una visita o cita en el tiempo (sin dependencias de Nest). */
export type SlotTiming = 'TIMED' | 'DAY_ONLY' | 'UNSCHEDULED';

/**
 * - TIMED: tiene hora (`startAt`).
 * - DAY_ONLY: sabemos el día pero no la hora (`scheduledDate`).
 * - UNSCHEDULED: ni lo uno ni lo otro.
 */
export function slotTiming(slot: {
  startAt: Date | null;
  scheduledDate?: Date | null;
}): SlotTiming {
  if (slot.scheduledDate && !slot.startAt) return 'DAY_ONLY';
  return slot.startAt ? 'TIMED' : 'UNSCHEDULED';
}

/**
 * Cita: siempre tiene `startAt`; es de día sin hora si lleva `scheduledDate`.
 * Con sus visitas: si tiene alguna viva y ninguna con hora o día, está sin
 * organizar (su `startAt` es solo la fecha que tenía). Si todas están anuladas
 * (cita anulada) se usa lo guardado.
 */
export function appointmentTiming(
  appointment: { scheduledDate?: Date | null },
  slots?: Array<{
    status: string;
    startAt: Date | null;
    scheduledDate?: Date | null;
  }>,
): SlotTiming {
  if (slots) {
    const live = slots.filter((slot) => slot.status !== 'CANCELLED');
    if (
      live.length > 0 &&
      !live.some((slot) => slot.startAt || slot.scheduledDate)
    ) {
      return 'UNSCHEDULED';
    }
  }
  return appointment.scheduledDate ? 'DAY_ONLY' : 'TIMED';
}

export function scheduledDateString(slot: {
  scheduledDate?: Date | null;
}): string | null {
  return slot.scheduledDate
    ? slot.scheduledDate.toISOString().slice(0, 10)
    : null;
}

/**
 * Una visita de solo día excluye hora, colocación automática y elevador.
 * Devuelve el día validado ('AAAA-MM-DD') o null si la visita no es de solo día.
 */
export function assertDayOnlyInput(input: {
  scheduledDate?: string | null;
  startAt?: string | Date | null;
  autoPlace?: boolean;
  bayId?: string | null;
}): string | null {
  if (!input.scheduledDate) return null;
  const date = assertDateOnly(input.scheduledDate, 'scheduledDate');
  if (input.startAt) {
    throw new BadRequestException(
      'Una visita no puede tener a la vez hora y solo día: elige una de las dos',
    );
  }
  if (input.autoPlace) {
    throw new BadRequestException(
      'Una visita de solo día no se coloca automáticamente en un hueco',
    );
  }
  if (input.bayId) {
    throw new BadRequestException(
      'Una visita sin hora no puede llevar elevador: no ocupa hueco',
    );
  }
  return date;
}
