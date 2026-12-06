import { PushKind, Role } from '@prisma/client';
import { isUUID } from 'class-validator';

/** `TEST` es interno: no está en el enum `PushKind` ni tiene preferencia. */
export type PushSendKind = PushKind | 'TEST';

export const ALL_PUSH_KINDS: PushKind[] = [
  PushKind.ASSISTANT_APPROVAL_PENDING,
  PushKind.ASSISTANT_RESULT,
  PushKind.MECHANIC_ASSIGNMENT,
  PushKind.STATUS_TIME_ALERT,
];

/** `kind` que aplican a un usuario según su rol ACTUAL (§6.3). SUPERADMIN cuenta como ADMIN. */
export function kindsForUser(user: {
  role: Role;
  isSchedulable?: boolean | null;
}): PushKind[] {
  const isAdmin = user.role === Role.ADMIN || user.role === Role.SUPERADMIN;
  const kinds: PushKind[] = [];
  if (isAdmin) kinds.push(PushKind.ASSISTANT_APPROVAL_PENDING);
  kinds.push(PushKind.ASSISTANT_RESULT);
  if (user.role === Role.MECHANIC || user.isSchedulable === true)
    kinds.push(PushKind.MECHANIC_ASSIGNMENT);
  if (isAdmin || user.role === Role.RECEPTIONIST)
    kinds.push(PushKind.STATUS_TIME_ALERT);
  return kinds;
}

/** Opciones de envío por tipo (§6.1). `topic` opaco: el servicio push no ve el nombre del aviso. */
export const PUSH_SEND_OPTIONS: Record<
  PushSendKind,
  { topic: string; ttl: number; urgency: 'normal' | 'high'; tag: string }
> = {
  ASSISTANT_APPROVAL_PENDING: {
    topic: 'a1',
    ttl: 86400,
    urgency: 'normal',
    tag: 'assistant-approval',
  },
  ASSISTANT_RESULT: {
    topic: 'a2',
    ttl: 86400,
    urgency: 'normal',
    tag: 'assistant-result',
  },
  MECHANIC_ASSIGNMENT: {
    topic: 'm1',
    ttl: 86400,
    urgency: 'high',
    tag: 'mechanic-assignment',
  },
  STATUS_TIME_ALERT: {
    topic: 's1',
    ttl: 3600,
    urgency: 'normal',
    tag: 'status-time-alert',
  },
  TEST: { topic: 't1', ttl: 60, urgency: 'normal', tag: 'push-test' },
};

/** Datos del aviso que aportan quienes lo disparan. La URL nunca viene del cliente. */
export interface PushTarget {
  workOrderId?: string;
  /** AAAA-MM-DD, para citas sin OT. */
  date?: string;
  /** Solo `ASSISTANT_RESULT`. */
  outcome?: 'APPROVED' | 'REJECTED';
}

export interface PushText {
  title: string;
  body: string;
  url: string;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidPushDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return (
    d.getUTCFullYear() === +m[1] &&
    d.getUTCMonth() === +m[2] - 1 &&
    d.getUTCDate() === +m[3]
  );
}

function validTarget(t: PushTarget | undefined): PushTarget | undefined {
  if (!t) return undefined;
  const out: PushTarget = {};
  if (typeof t.workOrderId === 'string' && isUUID(t.workOrderId))
    out.workOrderId = t.workOrderId.toLowerCase();
  if (isValidPushDate(t.date)) out.date = t.date;
  if (t.outcome === 'APPROVED' || t.outcome === 'REJECTED')
    out.outcome = t.outcome;
  return out;
}

/**
 * Título, texto y `url` de un aviso (§4.4, D-244: sin matrícula ni datos personales).
 * `count` = avisos agrupados para el mismo destinatario y `kind`; `targets` = destinos de cada
 * uno. La `url` sale de una plantilla fija con UUID y fecha validados.
 */
export function buildPushText(
  kind: PushSendKind,
  count: number,
  targets: Array<PushTarget | undefined>,
): PushText {
  const n = Math.max(1, Math.floor(count));
  const single = n === 1 ? validTarget(targets[0]) : undefined;
  switch (kind) {
    case 'ASSISTANT_APPROVAL_PENDING':
      return {
        title: 'Asistente',
        body:
          n === 1
            ? 'Hay un borrador del asistente por aprobar'
            : `Hay ${n} borradores del asistente por aprobar`,
        url: '/asistente/por-aprobar',
      };
    case 'ASSISTANT_RESULT': {
      const outcomes = new Set(targets.map((t) => validTarget(t)?.outcome));
      const only = outcomes.size === 1 ? [...outcomes][0] : undefined;
      const body =
        n === 1 && only === 'APPROVED'
          ? 'Tu borrador del asistente se ha aprobado'
          : n === 1 && only === 'REJECTED'
            ? 'Tu borrador del asistente se ha rechazado'
            : 'Tus borradores del asistente tienen novedades';
      return { title: 'Asistente', body, url: '/asistente' };
    }
    case 'MECHANIC_ASSIGNMENT': {
      const title = 'Trabajo asignado';
      if (n > 1)
        return {
          title,
          body: `Tienes ${n} trabajos nuevos asignados`,
          url: '/workflow?view=today',
        };
      if (single?.workOrderId)
        return {
          title,
          body: 'Tienes un trabajo nuevo asignado',
          url: `/work-orders/${single.workOrderId}`,
        };
      if (single?.date)
        return {
          title,
          body: 'Tienes una cita nueva asignada',
          url: `/schedule?date=${single.date}`,
        };
      return {
        title,
        body: 'Tienes un trabajo nuevo asignado',
        url: '/workflow?view=today',
      };
    }
    case 'STATUS_TIME_ALERT':
      return {
        title: 'Alerta de tiempo',
        body:
          n === 1
            ? 'Una OT ha superado su tiempo en estado'
            : `${n} OT han superado su tiempo en estado`,
        url:
          n === 1 && single?.workOrderId
            ? `/work-orders/${single.workOrderId}`
            : '/dashboard',
      };
    case 'TEST':
      return {
        title: 'Gestión Taller',
        body: 'Aviso de prueba: los avisos funcionan',
        url: '/cuenta/app',
      };
  }
}
