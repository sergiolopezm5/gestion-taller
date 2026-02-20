export const queryKeys = {
  me: ['me'] as const,
  customers: ['customers'] as const,
  vehicles: (customerId?: string) => ['vehicles', { customerId: customerId ?? null }] as const,
  workOrders: (status?: string) => ['work-orders', { status: status ?? null }] as const,
  workOrderDetail: (id: string) => ['work-order-detail', id] as const,
  workTasks: (workOrderId: string) => ['work-tasks', workOrderId] as const,
}
