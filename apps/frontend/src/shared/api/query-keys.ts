export const queryKeys = {
  me: ["me"] as const,
  dashboardConfig: ["dashboard-config"] as const,
  dashboardData: (widgetIds: string[], range: string) =>
    ["dashboard-data", { widgetIds, range }] as const,
  tenantUsers: ["tenant-users"] as const,
  usersAssignable: ["users-assignable"] as const,
  settings: ["settings"] as const,
  settingsAppearance: (tenantId: string) =>
    ["settings-appearance", tenantId] as const,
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
  vehicleFluidsAll: ["vehicle-fluids"] as const,
  vehicleFluids: (plate: string) => ["vehicle-fluids", plate] as const,
  // Prefijo propio: invalidar `vehicleFluidsAll` no vuelve a bajar las imágenes; `fetchedAt` sí.
  vehicleFluidsImage: (source: string, productId: string, plate: string, fetchedAt: string) =>
    ["vehicle-fluids-image", source, productId, plate, fetchedAt] as const,
  fluidsIadaAll: ["vehicle-fluids-iada"] as const,
  fluidsIadaMakes: (category: string) => ["vehicle-fluids-iada", "makes", category] as const,
  fluidsIadaModels: (category: string, makeId: string) =>
    ["vehicle-fluids-iada", "models", category, makeId] as const,
  fluidsIadaTypes: (category: string, modelId: string) =>
    ["vehicle-fluids-iada", "types", category, modelId] as const,
  materials: (active?: "true" | "false" | "all") =>
    ["materials", { active: active ?? null }] as const,
  materialSkuPreview: (payload: object) =>
    ["materials-sku-preview", payload] as const,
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
  agendaEvents: (params: { from: string; to: string }) =>
    ["agenda-events", params] as const,
  calendarIntegrations: ["calendar-integrations"] as const,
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
  workOrderDeletionImpact: (id: string) =>
    ["work-order-deletion-impact", id] as const,
  maintenanceSummary: ["maintenance-summary"] as const,
  workOrderStatusHistory: (id: string) =>
    ["work-order-status-history", id] as const,
  shelves: (availableOnly = false) => ["shelves", { availableOnly }] as const,
  capacityResources: ["capacity", "resources"] as const,
  capacityDays: (from: string, to: string) => ["capacity", "days", { from, to }] as const,
  capacitySuggestions: (params: object) => ["capacity", "suggestions", params] as const,
  dayPlan: (params: object) => ["capacity", "day-plan", params] as const,
  bays: ["bays"] as const,
  workSlotBacklog: ["work-slots", "backlog"] as const,
  workSlotsRange: (from: string, to: string) => ["work-slots", "range", { from, to }] as const,
  workOrderSlots: (workOrderId: string) => ["work-slots", "work-order", workOrderId] as const,
  agendaFeed: (from: string, to: string) => ["agenda", { from, to }] as const,
  appointment: (id: string) => ["appointments", id] as const,
  shopDay: (date: string) => ["shop-day", date] as const,
  shopDayOrganizer: ["shop-day", "organizer"] as const,
  workOrderShelf: (workOrderId: string) =>
    ["work-order-shelf", workOrderId] as const,
  workOrderProcurementSummary: (id: string) =>
    ["work-order-procurement-summary", id] as const,
  workflowColumns: ["workflow-columns"] as const,
  workflowBoard: (filters?: Record<string, unknown>) =>
    ["workflow-board", filters ?? {}] as const,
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
  // Fichajes en marcha de una OT (aviso al facturar). Cuelga de "time-entries".
  workOrderActiveTimeEntries: (workOrderId: string) =>
    ["time-entries", { workOrderId, active: "true" }] as const,
  serviceTimeEntries: (workOrderServiceId: string) =>
    ["time-entries", { workOrderServiceId }] as const,
  myActiveTimeEntry: (userId?: string) =>
    ["time-entries", { active: "true", userId: userId ?? null }] as const,
  // Prefijos para invalidar tras aplicar un fichaje por voz.
  timeEntriesAll: ["time-entries"] as const,
  workOrderServicesAll: ["work-order-services"] as const,
  workOrderDetailAll: ["work-order-detail"] as const,
  shopDayAll: ["shop-day"] as const,
  assistantCapabilities: ["assistant", "capabilities"] as const,
  assistantSettings: ["assistant", "settings"] as const,
  aiSettings: ["ai-settings"] as const,
  assistantDraft: (id: string) => ["assistant", "draft", id] as const,
  // Bandeja: el prefijo invalida todas las listas; el contador es una consulta aparte.
  assistantDraftsAll: ["assistant", "drafts"] as const,
  assistantDrafts: (params: {
    scope: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }) => ["assistant", "drafts", params] as const,
  assistantPendingCount: ["assistant", "pending-count"] as const,
  // Búsqueda en servidor de las dudas del asistente (`work-orders` | `vehicles`).
  assistantLookup: (kind: string, q: string, pageSize: number) =>
    ["assistant", "lookup", kind, q, pageSize] as const,
  // Tarifa de mano de obra por defecto del taller (precarga el alta a mano).
  laborDefaults: ["settings", "labor-defaults"] as const,
  // Prefijos que cambia aplicar mano de obra, material u OT nuevas.
  workOrderLaborsAll: ["work-order-labors"] as const,
  workOrderPartsAll: ["work-order-parts"] as const,
  workOrderServiceLaborsAll: ["work-order-service-labors"] as const,
  workOrdersAll: ["work-orders"] as const,
  workflowBoardAll: ["workflow-board"] as const,
  // Avisos push (T-0038): configuración del servidor, preferencias y dispositivos del usuario.
  pushConfig: ["push", "config"] as const,
  pushPreferences: ["push", "preferences"] as const,
  pushDevices: (endpointHash: string | null) =>
    ["push", "devices", endpointHash] as const,
  pushDevicesAll: ["push", "devices"] as const,
};
