export const queryKeys = {
  me: ['me'] as const,
  settings: ['settings'] as const,
  customers: ['customers'] as const,
  materials: (active?: 'true' | 'false' | 'all') =>
    ['materials', { active: active ?? null }] as const,
  inventory: ['inventory'] as const,
  scheduleResources: (type?: string) => ['schedule-resources', { type: type ?? null }] as const,
  scheduleSlots: (params: { from: string; to: string; resourceId?: string }) =>
    ['schedule-slots', params] as const,
  scheduleAvailability: (params: {
    date: string
    minutes: number
    preference?: string
    resourceId?: string
  }) => ['schedule-availability', params] as const,
  appointments: (params: { from: string; to: string }) => ['appointments', params] as const,
  vehicles: (customerId?: string) => ['vehicles', { customerId: customerId ?? null }] as const,
  workOrders: (status?: string) => ['work-orders', { status: status ?? null }] as const,
  workOrderDetail: (id: string) => ['work-order-detail', id] as const,
  workOrderParts: (workOrderId: string) => ['work-order-parts', workOrderId] as const,
  workTasks: (workOrderId: string) => ['work-tasks', workOrderId] as const,
}
