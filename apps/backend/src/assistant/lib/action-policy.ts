import { Role } from '@prisma/client';
import { IMPLIED_ROLES } from '../../common/guards/roles.guard';
import { AssistantActionType } from './assistant.types';

export type ActionMode = 'TAP' | 'APPROVAL' | 'BLOCKED';

export interface ActionPolicy {
  mode: ActionMode;
  reason: string | null;
}

export const COMING_SOON_REASON = 'Disponible próximamente';

/** Acciones de MO y material: si el autor no es ADMIN, las aplica un ADMIN al aprobar. */
export const APPROVAL_TYPES: ReadonlySet<AssistantActionType> =
  new Set<AssistantActionType>(['ADD_LABOR', 'ADD_MATERIAL']);

const TAP: ActionPolicy = { mode: 'TAP', reason: null };
const APPROVAL: ActionPolicy = { mode: 'APPROVAL', reason: null };
const blocked = (reason: string): ActionPolicy => ({ mode: 'BLOCKED', reason });

function hasRole(role: Role, target: Role) {
  return IMPLIED_ROLES[role].includes(target);
}

/**
 * Matriz de roles del spec, sin tener en cuenta si la acción está implementada.
 * SUPERADMIN implica ADMIN, igual que `RolesGuard`.
 */
export function rolePolicyFor(
  type: AssistantActionType,
  role: Role,
): ActionPolicy {
  const isAdmin = hasRole(role, Role.ADMIN);
  switch (type) {
    case 'CLOCK_START':
      return isAdmin || role === Role.MECHANIC
        ? TAP
        : blocked('Tu rol no ficha');
    case 'CLOCK_STOP':
      return TAP;
    case 'ADD_LABOR':
    case 'ADD_MATERIAL':
      return isAdmin ? TAP : APPROVAL;
    case 'CREATE_WORK_ORDER':
      return isAdmin || role === Role.RECEPTIONIST
        ? TAP
        : blocked('Tu rol no puede crear órdenes de trabajo');
    case 'CREATE_APPOINTMENT':
    case 'RESCHEDULE_APPOINTMENT':
    case 'SET_APPOINTMENT_STATUS':
    case 'ADD_APPOINTMENT_JOBS':
    case 'ASSIGN_APPOINTMENT_MECHANIC':
      return isAdmin ||
        role === Role.RECEPTIONIST ||
        role === Role.ADMINISTRATION
        ? TAP
        : blocked('Tu rol no gestiona citas');
    default:
      return blocked(COMING_SOON_REASON);
  }
}

/**
 * Política final: una acción sin applier registrado sale bloqueada para todos los roles.
 * `implemented` sale del registro de appliers (única fuente de verdad).
 */
export function policyFor(
  type: AssistantActionType,
  role: Role,
  implemented: ReadonlySet<AssistantActionType>,
): ActionPolicy {
  if (!implemented.has(type)) return blocked(COMING_SOON_REASON);
  return rolePolicyFor(type, role);
}
