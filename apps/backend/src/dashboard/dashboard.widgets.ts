import { Role } from '@prisma/client';

export type DashboardWidgetSize = 'S' | 'M' | 'L';
export type DashboardRange = 'today' | '7d' | '30d';
export type DashboardWidgetCategory =
  | 'work-orders'
  | 'schedule'
  | 'time'
  | 'workshop'
  | 'inventory'
  | 'administration';

export type DashboardWidgetAction = {
  label: string;
  to: string;
  requiredRoles?: Role[];
};

export type DashboardWidgetDefinition = {
  id: string;
  title: string;
  description: string;
  category: DashboardWidgetCategory;
  allowedRoles: Role[];
  defaultSize: DashboardWidgetSize;
  supportedSizes: DashboardWidgetSize[];
  defaultVisibleByRole: Partial<Record<Role, boolean>>;
  dataKey: string;
  refreshIntervalMs?: number;
  actions: DashboardWidgetAction[];
  /** Si hay un layout guardado que no lo incluye, el widget queda oculto (no se añade solo). */
  hideWhenMissingFromSavedLayout?: boolean;
};

export type DashboardLayoutItem = {
  widgetId: string;
  visible: boolean;
  order: number;
  size: DashboardWidgetSize;
};

export type DashboardLayout = {
  version: number;
  items: DashboardLayoutItem[];
};

const ADMIN_ROLES = [Role.SUPERADMIN, Role.ADMIN];
const OPERATIVE_ROLES = [Role.SUPERADMIN, Role.ADMIN, Role.MECHANIC];
const TIME_ROLES = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.RECEPTIONIST,
  Role.ADMINISTRATION,
  Role.MECHANIC,
];
const TEAM_TIME_ROLES = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.RECEPTIONIST,
  Role.ADMINISTRATION,
];

const visibleForAdminsAndMechanics = {
  [Role.SUPERADMIN]: true,
  [Role.ADMIN]: true,
  [Role.MECHANIC]: true,
} satisfies Partial<Record<Role, boolean>>;

const visibleForAdmins = {
  [Role.SUPERADMIN]: true,
  [Role.ADMIN]: true,
} satisfies Partial<Record<Role, boolean>>;

const visibleForMechanic = {
  [Role.MECHANIC]: true,
} satisfies Partial<Record<Role, boolean>>;

const visibleForTimeRoles = {
  [Role.SUPERADMIN]: true,
  [Role.ADMIN]: true,
  [Role.RECEPTIONIST]: true,
  [Role.ADMINISTRATION]: true,
} satisfies Partial<Record<Role, boolean>>;

export const DASHBOARD_LAYOUT_VERSION = 1;

export const DASHBOARD_WIDGETS: DashboardWidgetDefinition[] = [
  {
    id: 'work-orders-summary',
    title: 'Resumen de OTs',
    description:
      'Abiertas, recibidas, en progreso, esperando piezas y finalizadas hoy.',
    category: 'work-orders',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdminsAndMechanics,
    dataKey: 'workOrdersSummary',
    refreshIntervalMs: 60_000,
    actions: [
      {
        label: 'Ver workflow',
        to: '/workflow',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'workflow-status',
    title: 'Estado del workflow',
    description: 'Distribución de OTs abiertas por estado y columna.',
    category: 'work-orders',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['M', 'L'],
    defaultVisibleByRole: visibleForAdminsAndMechanics,
    dataKey: 'workflowStatus',
    refreshIntervalMs: 60_000,
    actions: [
      {
        label: 'Abrir workflow',
        to: '/workflow',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'workflow-alerts',
    title: 'Alertas por tiempo en estado',
    description:
      'OTs que llevan en su estado más tiempo del límite configurado.',
    category: 'work-orders',
    allowedRoles: TIME_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: {
      [Role.SUPERADMIN]: true,
      [Role.ADMIN]: true,
      [Role.RECEPTIONIST]: true,
      [Role.ADMINISTRATION]: true,
      [Role.MECHANIC]: true,
    },
    dataKey: 'workflowAlerts',
    refreshIntervalMs: 60_000,
    actions: [
      { label: 'Ver tablero', to: '/workflow', requiredRoles: TIME_ROLES },
    ],
    hideWhenMissingFromSavedLayout: true,
  },
  {
    id: 'priority-open-orders',
    title: 'OTs prioritarias',
    description: 'Órdenes abiertas con prioridad alta o urgente.',
    category: 'work-orders',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdminsAndMechanics,
    dataKey: 'priorityOpenOrders',
    refreshIntervalMs: 60_000,
    actions: [
      {
        label: 'Gestionar OTs',
        to: '/workflow',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'stale-work-orders',
    title: 'OTs antiguas abiertas',
    description: 'Órdenes abiertas con más antigüedad.',
    category: 'work-orders',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'staleWorkOrders',
    refreshIntervalMs: 120_000,
    actions: [
      {
        label: 'Revisar workflow',
        to: '/workflow',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'missing-consent',
    title: 'Consentimientos pendientes',
    description: 'OTs abiertas sin firma de consentimiento.',
    category: 'work-orders',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'missingConsent',
    refreshIntervalMs: 120_000,
    actions: [
      { label: 'Ver OTs', to: '/workflow', requiredRoles: OPERATIVE_ROLES },
    ],
  },
  {
    id: 'done-not-invoiced',
    title: 'Finalizadas sin facturar',
    description: 'OTs finalizadas que todavía no tienen factura registrada.',
    category: 'administration',
    allowedRoles: ADMIN_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'doneNotInvoiced',
    refreshIntervalMs: 120_000,
    actions: [
      {
        label: 'Ver documentos',
        to: '/documents/repair-orders',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'today-appointments',
    title: 'Citas de hoy',
    description: 'Agenda prevista para el día.',
    category: 'schedule',
    allowedRoles: ADMIN_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'todayAppointments',
    refreshIntervalMs: 60_000,
    actions: [
      { label: 'Abrir agenda', to: '/schedule', requiredRoles: ADMIN_ROLES },
    ],
  },
  {
    id: 'upcoming-appointments',
    title: 'Próximas citas',
    description: 'Siguientes entradas de agenda confirmadas o planificadas.',
    category: 'schedule',
    allowedRoles: ADMIN_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'upcomingAppointments',
    refreshIntervalMs: 60_000,
    actions: [
      { label: 'Abrir agenda', to: '/schedule', requiredRoles: ADMIN_ROLES },
    ],
  },
  {
    id: 'today-capacity',
    title: 'Capacidad de hoy',
    description: 'Minutos disponibles y reservados en agenda.',
    category: 'schedule',
    allowedRoles: ADMIN_ROLES,
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'todayCapacity',
    refreshIntervalMs: 120_000,
    actions: [
      {
        label: 'Configurar agenda',
        to: '/settings/agenda',
        requiredRoles: ADMIN_ROLES,
      },
    ],
  },
  {
    id: 'my-active-timer',
    title: 'Mi fichaje activo',
    description: 'Cronómetro actual del usuario.',
    category: 'time',
    allowedRoles: TIME_ROLES,
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    defaultVisibleByRole: {
      [Role.SUPERADMIN]: true,
      [Role.ADMIN]: true,
      [Role.MECHANIC]: true,
    },
    dataKey: 'myActiveTimer',
    refreshIntervalMs: 30_000,
    actions: [
      {
        label: 'Ir a fichajes',
        to: '/time-tracking',
        requiredRoles: TIME_ROLES,
      },
    ],
  },
  {
    id: 'team-active-timers',
    title: 'Fichajes activos',
    description: 'Usuarios con trabajo en curso.',
    category: 'time',
    allowedRoles: TEAM_TIME_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForTimeRoles,
    dataKey: 'teamActiveTimers',
    refreshIntervalMs: 30_000,
    actions: [
      {
        label: 'Ver fichajes',
        to: '/time-tracking',
        requiredRoles: TIME_ROLES,
      },
    ],
  },
  {
    id: 'my-time-today',
    title: 'Mi tiempo de hoy',
    description: 'Horas registradas por el usuario durante el día.',
    category: 'time',
    allowedRoles: TIME_ROLES,
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    defaultVisibleByRole: {
      [Role.MECHANIC]: true,
    },
    dataKey: 'myTimeToday',
    refreshIntervalMs: 60_000,
    actions: [
      { label: 'Historial', to: '/time-tracking', requiredRoles: TIME_ROLES },
    ],
  },
  {
    id: 'team-time-today',
    title: 'Tiempo del equipo',
    description: 'Horas del día agrupadas por usuario.',
    category: 'time',
    allowedRoles: TEAM_TIME_ROLES,
    defaultSize: 'M',
    supportedSizes: ['M', 'L'],
    defaultVisibleByRole: visibleForTimeRoles,
    dataKey: 'teamTimeToday',
    refreshIntervalMs: 60_000,
    actions: [
      {
        label: 'Ver histórico',
        to: '/time-tracking',
        requiredRoles: TIME_ROLES,
      },
    ],
  },
  {
    id: 'my-assigned-labors',
    title: 'Mis trabajos asignados',
    description: 'Mano de obra pendiente o en curso asignada al usuario.',
    category: 'workshop',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForMechanic,
    dataKey: 'myAssignedLabors',
    refreshIntervalMs: 60_000,
    actions: [
      {
        label: 'Abrir workflow',
        to: '/workflow',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'labors-in-progress',
    title: 'Trabajos en progreso',
    description: 'Mano de obra marcada como en curso.',
    category: 'workshop',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'laborsInProgress',
    refreshIntervalMs: 60_000,
    actions: [
      {
        label: 'Ver workflow',
        to: '/workflow',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'service-progress',
    title: 'Avance de servicios',
    description:
      'Comparativa de tiempo estimado y trabajado en servicios abiertos.',
    category: 'workshop',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'serviceProgress',
    refreshIntervalMs: 120_000,
    actions: [
      {
        label: 'Gestionar workflow',
        to: '/workflow',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'low-stock',
    title: 'Stock bajo',
    description:
      'Materiales con existencias por debajo del mínimo configurado.',
    category: 'inventory',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdminsAndMechanics,
    dataKey: 'lowStock',
    refreshIntervalMs: 180_000,
    actions: [
      {
        label: 'Ver stock bajo',
        to: '/inventory/low-stock',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'pending-normalization',
    title: 'Normalización pendiente',
    description: 'Materiales que requieren completar datos de catálogo.',
    category: 'inventory',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'pendingNormalization',
    refreshIntervalMs: 180_000,
    actions: [
      {
        label: 'Ver materiales',
        to: '/inventory/materials',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'pending-purchase-requests',
    title: 'Solicitudes pendientes',
    description: 'Solicitudes de compra todavía no completadas.',
    category: 'inventory',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'pendingPurchaseRequests',
    refreshIntervalMs: 180_000,
    actions: [
      {
        label: 'Ver solicitudes',
        to: '/suppliers/purchase-requests',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'pending-purchase-orders',
    title: 'Pedidos pendientes',
    description: 'Pedidos de proveedor no recibidos por completo.',
    category: 'inventory',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'pendingPurchaseOrders',
    refreshIntervalMs: 180_000,
    actions: [
      {
        label: 'Ver pedidos',
        to: '/suppliers/purchase-orders',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'parts-pending-by-work-order',
    title: 'Piezas pendientes por OT',
    description: 'Piezas placeholder pendientes de concretar en OTs.',
    category: 'inventory',
    allowedRoles: OPERATIVE_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdminsAndMechanics,
    dataKey: 'partsPendingByWorkOrder',
    refreshIntervalMs: 180_000,
    actions: [
      {
        label: 'Abrir workflow',
        to: '/workflow',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'supplier-invoice-reconciliation',
    title: 'Conciliación proveedor',
    description: 'Facturas de proveedor pendientes o con diferencias.',
    category: 'administration',
    allowedRoles: ADMIN_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'supplierInvoiceReconciliation',
    refreshIntervalMs: 180_000,
    actions: [
      {
        label: 'Ver facturas',
        to: '/suppliers/invoices',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'recent-supplier-documents',
    title: 'Documentos proveedor recientes',
    description: 'Últimos pedidos, albaranes y facturas de proveedor.',
    category: 'administration',
    allowedRoles: ADMIN_ROLES,
    defaultSize: 'M',
    supportedSizes: ['M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'recentSupplierDocuments',
    refreshIntervalMs: 180_000,
    actions: [
      {
        label: 'Ver proveedores',
        to: '/suppliers',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
  {
    id: 'estimated-work-order-value',
    title: 'Valor estimado de OTs',
    description: 'Importes desde snapshots actuales de mano de obra y piezas.',
    category: 'administration',
    allowedRoles: ADMIN_ROLES,
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    defaultVisibleByRole: visibleForAdmins,
    dataKey: 'estimatedWorkOrderValue',
    refreshIntervalMs: 180_000,
    actions: [
      {
        label: 'Ver documentos',
        to: '/documents',
        requiredRoles: OPERATIVE_ROLES,
      },
    ],
  },
];

export function canUseDashboardWidget(
  definition: DashboardWidgetDefinition,
  role: Role,
) {
  return definition.allowedRoles.includes(role);
}

export function roleCanUseAction(action: DashboardWidgetAction, role: Role) {
  return !action.requiredRoles || action.requiredRoles.includes(role);
}
