import type { UserRole } from "@/features/auth/model/types";

export const ADMIN_LIKE_ROLES: UserRole[] = ["SUPERADMIN", "ADMIN"];
export const OPERATIVE_ROLES: UserRole[] = ["SUPERADMIN", "ADMIN", "MECHANIC"];
export const SUPERADMIN_ROLES: UserRole[] = ["SUPERADMIN"];

export function hasRequiredRole(
  role: UserRole | null | undefined,
  requiredRoles: UserRole[],
) {
  return Boolean(role && requiredRoles.includes(role));
}

export function isSuperAdmin(role: UserRole | null | undefined) {
  return hasRequiredRole(role, SUPERADMIN_ROLES);
}

export function isAdminLike(role: UserRole | null | undefined) {
  return hasRequiredRole(role, ADMIN_LIKE_ROLES);
}

export function isOperativeRole(role: UserRole | null | undefined) {
  return hasRequiredRole(role, OPERATIVE_ROLES);
}

export function canAccessSchedule(role: UserRole | null | undefined) {
  return hasRequiredRole(role, ["SUPERADMIN", "ADMIN", "RECEPTIONIST", "ADMINISTRATION", "MECHANIC"]);
}

/** Dar citas, mover trabajo en la agenda y organizar el día. */
export function canWriteSchedule(role: UserRole | null | undefined) {
  return hasRequiredRole(role, ["SUPERADMIN", "ADMIN", "RECEPTIONIST", "ADMINISTRATION"]);
}

export function canAccessSettings(role: UserRole | null | undefined) {
  return isAdminLike(role);
}

export function canAccessUsersSettings(role: UserRole | null | undefined) {
  return isSuperAdmin(role);
}

export function canWriteAdminFeatures(role: UserRole | null | undefined) {
  return isAdminLike(role);
}

/** Roles que trabajan con el workflow (tablero, lista y "Hoy"). */
export const WORKFLOW_ROLES: UserRole[] = ["SUPERADMIN", "ADMIN", "RECEPTIONIST", "ADMINISTRATION", "MECHANIC"];

export function canAccessWorkflow(role: UserRole | null | undefined) {
  return hasRequiredRole(role, WORKFLOW_ROLES);
}

/** Cambiar estado de una OT (arrastrar en el tablero, menú de estado). */
export function canChangeWorkOrderStatus(role: UserRole | null | undefined) {
  return hasRequiredRole(role, WORKFLOW_ROLES);
}

/** Recibir/entregar vehículos, asignar estanterías, planificar el día. */
export function canManageShopFloor(role: UserRole | null | undefined) {
  return hasRequiredRole(role, ["SUPERADMIN", "ADMIN", "RECEPTIONIST", "ADMINISTRATION"]);
}

/** Crear órdenes de trabajo (y, con el asistente, buscar vehículos para ellas). */
export function canCreateWorkOrder(role: UserRole | null | undefined) {
  return hasRequiredRole(role, ["SUPERADMIN", "ADMIN", "RECEPTIONIST"]);
}

/** Buscar artículos del inventario (`GET /inventory/search`, solo ADMIN y MECHANIC en el backend; SUPERADMIN implica ADMIN). */
export function canSearchInventory(role: UserRole | null | undefined) {
  return hasRequiredRole(role, ["SUPERADMIN", "ADMIN", "MECHANIC"]);
}

export function canCreatePurchaseRequest(role: UserRole | null | undefined) {
  return isOperativeRole(role);
}

/** Consultar fluidos por matrícula (gasta cupo del taller). ADMINISTRATION solo ve lo guardado. */
export function canConsultFluids(role: UserRole | null | undefined) {
  return hasRequiredRole(role, ["SUPERADMIN", "ADMIN", "RECEPTIONIST", "MECHANIC"]);
}
