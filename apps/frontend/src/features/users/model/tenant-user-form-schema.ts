import { z } from 'zod'
import { normalizeWeeklySchedule } from '@/features/planning/lib/weekly-schedule'
import { addWeeklyScheduleIssues } from '@/features/planning/model/weekly-schedule-schema'
import type { WeeklySchedule } from '@/features/planning/model/types'
import type { UserRole } from '@/features/auth/model/types'
import { USER_LIMITS as L } from '@/features/users/model/limits'
import type {
  CreateTenantUserDto,
  TenantUser,
  UpdateTenantUserDto,
} from '@/features/users/model/types'
import '@/shared/forms/zod-es'

const ROLES = ['SUPERADMIN', 'ADMIN', 'RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC'] as const

/**
 * Esquema del formulario de usuario (alta y edición): mismas reglas que `CreateTenantUserDto` /
 * `UpdateTenantUserDto`. La contraseña solo se pide en el alta (en edición no se envía).
 */
export function tenantUserFormSchema(isCreate: boolean) {
  return z
    .object({
      displayName: z.string().max(L.displayName),
      email: z
        .string()
        .trim()
        .min(1, 'Indica el email del usuario')
        .max(L.email)
        .refine((value) => value === '' || z.email().safeParse(value).success, 'El email no tiene un formato válido'),
      password: isCreate
        ? z
            .string()
            .min(L.passwordMin, `La contraseña debe tener al menos ${L.passwordMin} caracteres`)
            .max(L.passwordMax)
        : z.string(),
      role: z.enum(ROLES),
      isSchedulable: z.boolean(),
      calendarColor: z
        .string()
        .regex(/^#[0-9A-Fa-f]{6}$/, 'El color debe tener formato #RRGGBB')
        .nullable(),
      productivityPercent: z.number().int().min(L.productivityMin).max(L.productivityMax),
      ownSchedule: z.boolean(),
      weeklySchedule: z.record(z.string(), z.array(z.object({ start: z.string(), end: z.string() }))),
    })
    .superRefine((values, ctx) => {
      if (values.isSchedulable && values.ownSchedule) addWeeklyScheduleIssues(ctx, values.weeklySchedule)
    })
}

export type TenantUserFormValues = {
  displayName: string
  email: string
  password: string
  role: UserRole
  isSchedulable: boolean
  calendarColor: string | null
  productivityPercent: number
  ownSchedule: boolean
  weeklySchedule: WeeklySchedule
}

export function tenantUserFormDefaults(user?: TenantUser | null, shopSchedule?: WeeklySchedule): TenantUserFormValues {
  return {
    displayName: user?.displayName ?? '',
    email: user?.email ?? '',
    password: '',
    role: user?.role ?? 'MECHANIC',
    isSchedulable: user?.isSchedulable ?? true,
    calendarColor: user?.calendarColor ?? null,
    productivityPercent: user?.productivityPercent ?? 100,
    ownSchedule: Boolean(user?.weeklySchedule),
    weeklySchedule: normalizeWeeklySchedule(user?.weeklySchedule, shopSchedule),
  }
}

function planningPayload(values: TenantUserFormValues) {
  return {
    isSchedulable: values.isSchedulable,
    calendarColor: values.calendarColor,
    productivityPercent: values.productivityPercent,
    weeklySchedule: values.ownSchedule ? values.weeklySchedule : null,
  }
}

export function tenantUserCreatePayload(values: TenantUserFormValues): CreateTenantUserDto {
  return {
    displayName: values.displayName.trim() || undefined,
    email: values.email.trim(),
    password: values.password,
    role: values.role,
    ...planningPayload(values),
  }
}

export function tenantUserUpdatePayload(values: TenantUserFormValues): UpdateTenantUserDto {
  return {
    displayName: values.displayName.trim(),
    email: values.email.trim(),
    role: values.role,
    ...planningPayload(values),
  }
}
