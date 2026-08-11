export const queryKeys = {
  me: ["me"] as const,
  dashboardConfig: ["dashboard-config"] as const,
  dashboardData: (widgetIds: string[], range: string) =>
    ["dashboard-data", { widgetIds, range }] as const,
  tenantUsers: ["tenant-users"] as const,
  usersAssignable: ["users-assignable"] as const,
  settings: ["settings"] as const,
  inspectionTemplates: (archived?: "true" | "false" | "all") =>
    ["inspection-templates", { archived: archived ?? "false" }] as const,
  inspectionTemplateDetail: (id: string) =>
    ["inspection-template-detail", id] as const,
  serviceTemplates: (archived?: "true" | "false" | "all") =>
    ["service-templates", { archived: archived ?? "false" }] as const,
  serviceTemplateDetail: (id: string) =>
    ["service-template-detail", id] as const,
  customers: (params?: { search?: string; active?: string }) =>
    [
      "customers",
      { search: params?.search ?? null, active: params?.active ?? "true" },
    ] as const,
  customerDetail: (id: string) => ["customer-detail", id] as const,
  vehicleDetail: (id: string) => ["vehicle-detail", id] as const,
  materials: (active?: "true" | "false" | "all") =>
    ["materials", { active: active ?? null }] as const,
  inventory: ["inventory"] as const,
  inventoryLowStock: ["inventory-low-stock"] as const,
  inventoryCategories: ["inventory-categories"] as const,
  inventorySubcategories: (categoryId?: string) =>
    ["inventory-subcategories", { categoryId: categoryId ?? null }] as const,
  inventorySettings: ["inventory-settings"] as const,
  inventorySearch: (q: string, limit = 10) =>
    ["inventory-search", { q, limit }] as const,
  inventoryItemSupplierLinks: (materialId: string) =>
    ["inventory-item-suppliers", materialId] as const,
  inventoryMovements: (materialId: string) =>
    ["inventory-movements", materialId] as const,
  inventorySuggestedSalePrice: (materialId: string, supplierId?: string) =>
    [
      "inventory-suggested-sale-price",
      { materialId, supplierId: supplierId ?? null },
    ] as const,
  suppliers: (active?: "true" | "false" | "all") =>
    ["suppliers", { active: active ?? "true" }] as const,
  purchaseRequests: ["purchase-requests"] as const,
  purchaseRequestDetail: (id: string) =>
    ["purchase-request-detail", id] as const,
  purchaseOrders: ["purchase-orders"] as const,
  purchaseOrderDetail: (id: string) => ["purchase-order-detail", id] as const,
  goodsReceipts: ["goods-receipts"] as const,
  goodsReceiptDetail: (id: string) => ["goods-receipt-detail", id] as const,
  supplierInvoices: ["supplier-invoices"] as const,
  supplierInvoiceDetail: (id: string) =>
    ["supplier-invoice-detail", id] as const,
  supplierReturns: ["supplier-returns"] as const,
  supplierRectificationInvoices: ["supplier-rectification-invoices"] as const,
  inventoryPendingNormalization: ["inventory-pending-normalization"] as const,
  scheduleResources: (type?: string) =>
    ["schedule-resources", { type: type ?? null }] as const,
  scheduleSlots: (params: { from: string; to: string; resourceId?: string }) =>
    ["schedule-slots", params] as const,
  scheduleAvailability: (params: {
    date: string;
    minutes: number;
    preference?: string;
    resourceId?: string;
  }) => ["schedule-availability", params] as const,
  appointments: (params: { from: string; to: string }) =>
    ["appointments", params] as const,
  vehicles: (params?: { customerId?: string; search?: string }) =>
    [
      "vehicles",
      {
        customerId: params?.customerId ?? null,
        search: params?.search ?? null,
      },
    ] as const,
  workOrders: (status?: string, search?: string) =>
    [
      "work-orders",
      { status: status ?? null, search: search ?? null },
    ] as const,
  documentsWorkOrders: (params?: {
    status?: string;
    search?: string;
    invoiced?: "true" | "false";
  }) =>
    [
      "documents-work-orders",
      {
        status: params?.status ?? null,
        search: params?.search ?? null,
        invoiced: params?.invoiced ?? null,
      },
    ] as const,
  workOrderDetail: (id: string) => ["work-order-detail", id] as const,
  workOrderProcurementSummary: (id: string) =>
    ["work-order-procurement-summary", id] as const,
  workflowColumns: ["workflow-columns"] as const,
  workflowBoard: (search?: string) =>
    ["workflow-board", { search: search ?? null }] as const,
  workflowCardPrefs: ["workflow-card-prefs"] as const,
  workOrderServices: (workOrderId: string) =>
    ["work-order-services", workOrderId] as const,
  workOrderLabors: (workOrderId: string) =>
    ["work-order-labors", workOrderId] as const,
  workOrderServiceLabors: (workOrderId: string, serviceId: string) =>
    ["work-order-service-labors", workOrderId, serviceId] as const,
  workOrderParts: (workOrderId: string) =>
    ["work-order-parts", workOrderId] as const,
  workOrderInspections: (workOrderId: string) =>
    ["work-order-inspections", workOrderId] as const,
  workOrderInspectionSummary: (workOrderId: string, inspectionId: string) =>
    ["work-order-inspection-summary", workOrderId, inspectionId] as const,
  timeEntries: (params?: Record<string, string>) =>
    ["time-entries", params ?? {}] as const,
  timeEntryHistory: (params: Record<string, string | undefined>) =>
    ["time-entries", "history", params] as const,
  workOrderTimeEntries: (workOrderId: string) =>
    ["time-entries", { workOrderId }] as const,
  serviceTimeEntries: (workOrderServiceId: string) =>
    ["time-entries", { workOrderServiceId }] as const,
  myActiveTimeEntry: (userId?: string) =>
    ["time-entries", { active: "true", userId: userId ?? null }] as const,
};
