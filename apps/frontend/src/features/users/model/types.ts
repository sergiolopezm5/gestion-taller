import type { UserRole } from "@/features/auth/model/types";

export type AssignableUserRole = Extract<
  UserRole,
  "SUPERADMIN" | "ADMIN" | "MECHANIC"
>;

export type AssignableUser = {
  id: string;
  email: string;
  displayName: string | null;
  role: AssignableUserRole;
  isSchedulable?: boolean;
  calendarColor?: string | null;
};

export type UserWeeklySchedule = Record<string, Array<{ start: string; end: string }>>;

export type UserPlanningFields = {
  isSchedulable?: boolean;
  calendarColor?: string | null;
  productivityPercent?: number;
  weeklySchedule?: UserWeeklySchedule | null;
};

export type TenantUser = {
  id: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  createdAt: string;
  isSchedulable: boolean;
  calendarColor: string | null;
  productivityPercent: number;
  weeklySchedule: UserWeeklySchedule | null;
};

export type CreateTenantUserDto = UserPlanningFields & {
  displayName?: string;
  email: string;
  password: string;
  role: UserRole;
};

export type UpdateTenantUserDto = UserPlanningFields & {
  displayName?: string;
  email?: string;
  role?: UserRole;
};

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Admin",
  RECEPTIONIST: "Recepcionista",
  ADMINISTRATION: "Administración",
  MECHANIC: "Mecánico",
};

export const TENANT_USER_ROLE_OPTIONS: Array<{
  value: UserRole;
  label: string;
}> = [
  { value: "SUPERADMIN", label: USER_ROLE_LABELS.SUPERADMIN },
  { value: "ADMIN", label: USER_ROLE_LABELS.ADMIN },
  { value: "RECEPTIONIST", label: USER_ROLE_LABELS.RECEPTIONIST },
  { value: "ADMINISTRATION", label: USER_ROLE_LABELS.ADMINISTRATION },
  { value: "MECHANIC", label: USER_ROLE_LABELS.MECHANIC },
];
