import type { LucideIcon } from 'lucide-react'
import {
  CalendarPlus,
  Car,
  ClipboardPlus,
  Clock3,
  FilePlus2,
  PackagePlus,
  ReceiptText,
  RotateCcw,
  ShoppingCart,
  Truck,
  UserPlus,
  Users,
  Warehouse,
} from 'lucide-react'
import type { UserRole } from '@/features/auth/model/types'
import {
  canAccessWorkflow,
  canCreatePurchaseRequest,
  canWriteAdminFeatures,
  canWriteSchedule,
  isSuperAdmin,
} from '@/features/auth/lib/permissions'

export type CreateIntent =
  | 'work-order'
  | 'appointment'
  | 'customer'
  | 'vehicle'
  | 'material'
  | 'tire'
  | 'supplier'
  | 'purchase-request'
  | 'purchase-order'
  | 'goods-receipt'
  | 'supplier-invoice'
  | 'supplier-return'
  | 'rectification-invoice'
  | 'inspection-template'
  | 'service-template'
  | 'tenant-user'
  | 'time-entry'

export type CreateActionRequest = {
  intent: CreateIntent
  prefill?: Record<string, string>
}

type CreateActionDefinition = {
  label: string
  path: string
  icon: LucideIcon
  isAllowed: (role: UserRole | null | undefined) => boolean
}

export const CREATE_ACTIONS: Record<CreateIntent, CreateActionDefinition> = {
  'work-order': {
    label: 'Nueva OT',
    path: '/workflow',
    icon: ClipboardPlus,
    isAllowed: canAccessWorkflow,
  },
  appointment: {
    label: 'Nueva cita',
    path: '/schedule',
    icon: CalendarPlus,
    isAllowed: canWriteSchedule,
  },
  customer: {
    label: 'Nuevo cliente',
    path: '/customers',
    icon: UserPlus,
    isAllowed: canWriteAdminFeatures,
  },
  vehicle: {
    label: 'Nuevo vehículo',
    path: '/vehicles',
    icon: Car,
    isAllowed: canWriteAdminFeatures,
  },
  material: {
    label: 'Nuevo material',
    path: '/inventory/materials',
    icon: PackagePlus,
    isAllowed: canWriteAdminFeatures,
  },
  tire: {
    label: 'Nuevo neumático',
    path: '/inventory/tires',
    icon: PackagePlus,
    isAllowed: canWriteAdminFeatures,
  },
  supplier: {
    label: 'Nuevo proveedor',
    path: '/suppliers/list',
    icon: Truck,
    isAllowed: canWriteAdminFeatures,
  },
  'purchase-request': {
    label: 'Nueva solicitud',
    path: '/suppliers/purchase-requests',
    icon: FilePlus2,
    isAllowed: canCreatePurchaseRequest,
  },
  'purchase-order': {
    label: 'Nuevo pedido',
    path: '/suppliers/purchase-orders',
    icon: ShoppingCart,
    isAllowed: canWriteAdminFeatures,
  },
  'goods-receipt': {
    label: 'Nuevo albarán',
    path: '/suppliers/goods-receipts',
    icon: Warehouse,
    isAllowed: canWriteAdminFeatures,
  },
  'supplier-invoice': {
    label: 'Nueva factura',
    path: '/suppliers/invoices',
    icon: ReceiptText,
    isAllowed: canWriteAdminFeatures,
  },
  'supplier-return': {
    label: 'Nueva devolución',
    path: '/suppliers/returns',
    icon: RotateCcw,
    isAllowed: canWriteAdminFeatures,
  },
  'rectification-invoice': {
    label: 'Nueva rectificativa',
    path: '/suppliers/rectifications',
    icon: ReceiptText,
    isAllowed: canWriteAdminFeatures,
  },
  'inspection-template': {
    label: 'Nueva plantilla de inspección',
    path: '/settings/inspection-templates',
    icon: ClipboardPlus,
    isAllowed: canWriteAdminFeatures,
  },
  'service-template': {
    label: 'Nuevo servicio predeterminado',
    path: '/settings/service-templates',
    icon: FilePlus2,
    isAllowed: canWriteAdminFeatures,
  },
  'tenant-user': {
    label: 'Nuevo usuario',
    path: '/settings/users',
    icon: Users,
    isAllowed: isSuperAdmin,
  },
  'time-entry': {
    label: 'Nuevo fichaje',
    path: '/time-tracking',
    icon: Clock3,
    isAllowed: (role) =>
      role === 'SUPERADMIN' ||
      role === 'ADMIN' ||
      role === 'MECHANIC' ||
      role === 'RECEPTIONIST' ||
      role === 'ADMINISTRATION',
  },
}

export const GLOBAL_CREATE_ACTIONS: CreateActionRequest[] = [
  { intent: 'work-order' },
  { intent: 'appointment' },
  { intent: 'vehicle' },
  { intent: 'customer' },
]

export function isCreateIntent(value: string | null): value is CreateIntent {
  return Boolean(value && value in CREATE_ACTIONS)
}

export function canUseCreateIntent(
  intent: CreateIntent,
  role: UserRole | null | undefined,
) {
  return CREATE_ACTIONS[intent].isAllowed(role)
}

export function buildCreateActionHref(action: CreateActionRequest) {
  const definition = CREATE_ACTIONS[action.intent]
  const params = new URLSearchParams(action.prefill)
  params.set('create', action.intent)
  return `${definition.path}?${params.toString()}`
}
