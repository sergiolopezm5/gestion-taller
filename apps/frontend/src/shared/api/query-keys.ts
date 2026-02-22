export const queryKeys = {
  me: ['me'] as const,
  settings: ['settings'] as const,
  customers: ['customers'] as const,
  materials: (active?: 'true' | 'false' | 'all') =>
    ['materials', { active: active ?? null }] as const,
  inventory: ['inventory'] as const,
  vehicles: (customerId?: string) => ['vehicles', { customerId: customerId ?? null }] as const,
  workOrders: (status?: string) => ['work-orders', { status: status ?? null }] as const,
  workOrderDetail: (id: string) => ['work-order-detail', id] as const,
  workOrderParts: (workOrderId: string) => ['work-order-parts', workOrderId] as const,
  workTasks: (workOrderId: string) => ['work-tasks', workOrderId] as const,
}
