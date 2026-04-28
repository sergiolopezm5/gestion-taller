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
  return isAdminLike(role);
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

export function canCreatePurchaseRequest(role: UserRole | null | undefined) {
  return isOperativeRole(role);
}
