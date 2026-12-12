<!-- GENERADO por scripts/docs/generate.mjs desde apps/frontend/src/app/router.tsx + src/features/*. NO EDITAR A MANO. -->
# Frontend · rutas y features

Formato rutas: `ruta componente [guard-de-rol]`. Las rutas privadas cuelgan de `RequireAuth` + `PrivateLayout`.

## Rutas

```
/                                            → /dashboard
/                                            PrivateLayout
/*                                           → /dashboard
/asistente                                   AssistantInboxPage
/asistente/por-aprobar                       AssistantInboxPage  [isAdminLike]
/cuenta/app                                  AccountAppPage
/customers                                   CustomersPage  [isOperativeRole]
/customers/:id                               CustomerDetailPage  [isOperativeRole]
/dashboard                                   DashboardPage
/documents                                   → /documents/repair-orders
/documents                                   DocumentsPage  [isOperativeRole]
/documents/invoices                          DocumentsInvoicesPage
/documents/quotes                            DocumentsQuotesPage
/documents/rectifications                    DocumentsRectificationsPage
/documents/repair-orders                     DocumentsRepairOrdersPage
/inventory                                   → /inventory/materials
/inventory                                   InventoryPage  [isOperativeRole]
/inventory/low-stock                         InventoryLowStockPage
/inventory/materials                         InventoryMaterialsPage
/inventory/materials/:materialId             InventoryItemDetailPage
/inventory/tires                             InventoryTiresPage
/inventory/tires/:materialId                 InventoryItemDetailPage
/login                                       LoginPage
/login                                       PublicLayout
/schedule                                    SchedulePage  [canAccessSchedule]
/settings                                    → /settings/empresa
/settings                                    SettingsPage  [canAccessSettings]
/settings/agenda                             SettingsAgendaPage
/settings/apariencia                         SettingsAparienciaPage
/settings/asistente                          SettingsAssistantPage
/settings/empresa                            SettingsEmpresaPage
/settings/estanterias                        SettingsShelvesPage
/settings/ia                                 SettingsAiPage
/settings/inspection-templates               SettingsInspectionTemplatesPage
/settings/integraciones                      SettingsIntegracionesPage
/settings/inventory-categories               SettingsInventoryCategoriesPage
/settings/inventory-configuration            SettingsInventoryConfigurationPage
/settings/limpieza                           SettingsCleanupPage  [isSuperAdmin]
/settings/pantallas                          SettingsScreensPage
/settings/service-templates                  SettingsServiceTemplatesPage
/settings/users                              SettingsUsersPage  [canAccessUsersSettings]
/suppliers                                   → /suppliers/list
/suppliers                                   SuppliersPage  [isOperativeRole]
/suppliers/goods-receipts                    SupplierGoodsReceiptsPage
/suppliers/goods-receipts/:id                SupplierGoodsReceiptDetailPage
/suppliers/invoices                          SupplierInvoicesPage
/suppliers/invoices/:id                      SupplierInvoiceDetailPage
/suppliers/list                              SuppliersListPage
/suppliers/new                               → /suppliers/list  [canAccessSettings]
/suppliers/purchase-orders                   SupplierPurchaseOrdersPage
/suppliers/purchase-orders/:id               SupplierPurchaseOrderDetailPage
/suppliers/purchase-requests                 SupplierPurchaseRequestsPage
/suppliers/purchase-requests/:id             SupplierPurchaseRequestDetailPage
/suppliers/rectifications                    SupplierRectificationInvoicesPage
/suppliers/returns                           SupplierReturnsPage
/time-tracking                               TimeTrackingPage
/tv/:token                                   TvPage
/vehicles                                    VehiclesPage  [isOperativeRole]
/vehicles/:id                                VehicleDetailPage  [isOperativeRole]
/work-orders                                 → /workflow
/work-orders/:id                             WorkOrderDetailPage  [canAccessWorkflow]
/workflow                                    WorkflowPage  [canAccessWorkflow]
/workshop/today                              → /workflow?view=today
/workshop/today/tv                           → /settings/pantallas
```

## Features (`src/features/<f>/`)

- **account** (6 ficheros, 546 líneas) · pages: account-app-page · api: 0 fns → — · components: 2
- **agenda** (4 ficheros, 347 líneas) · pages: — · api: 5 fns → /agenda · components: 1
- **appointments** (12 ficheros, 1651 líneas) · pages: — · api: 7 fns → /appointments · components: 6
- **assistant** (92 ficheros, 8520 líneas) · pages: assistant-inbox-page · api: 16 fns → /assistant · components: 50
- **auth** (12 ficheros, 871 líneas) · pages: login-page · api: 2 fns → /auth /me · components: 3
- **calendarIntegrations** (6 ficheros, 1326 líneas) · pages: — · api: 6 fns → /calendar-integrations · components: 2
- **customers** (10 ficheros, 1300 líneas) · pages: customer-detail-page, customers-page · api: 5 fns → /customers · components: 4
- **dashboard** (7 ficheros, 1451 líneas) · pages: dashboard-page · api: 4 fns → /dashboard · components: 4
- **documents** (8 ficheros, 564 líneas) · pages: documents-invoices-page, documents-page, documents-quotes-page, documents-rectifications-page, documents-repair-orders-page · api: 0 fns → — · components: 3
- **estimations** (5 ficheros, 385 líneas) · pages: — · api: 4 fns → /estimations /ai-settings · components: 2
- **goodsReceipts** (5 ficheros, 764 líneas) · pages: — · api: 6 fns → /goods-receipts · components: 3
- **inspectionTemplates** (4 ficheros, 812 líneas) · pages: inspection-templates-settings-page · api: 15 fns → /inspection-templates /inspection-template-sections /inspection-template-items · components: 1
- **inventory** (23 ficheros, 3601 líneas) · pages: inventory-item-detail-page, inventory-low-stock-page, inventory-materials-page, inventory-page, inventory-tires-page · api: 26 fns → /inventory · components: 14
- **maintenance** (5 ficheros, 580 líneas) · pages: — · api: 5 fns → /maintenance · components: 1
- **materials** (7 ficheros, 953 líneas) · pages: — · api: 5 fns → /materials · components: 4
- **planning** (17 ficheros, 2849 líneas) · pages: — · api: 17 fns → /capacity /work-orders /bays /work-slots · components: 8
- **purchaseOrders** (6 ficheros, 682 líneas) · pages: — · api: 6 fns → /purchase-orders · components: 4
- **purchaseRequests** (5 ficheros, 1014 líneas) · pages: — · api: 6 fns → /purchase-requests · components: 2
- **schedule** (13 ficheros, 2800 líneas) · pages: schedule-page · api: 0 fns → — · components: 9
- **serviceTemplates** (13 ficheros, 1652 líneas) · pages: service-templates-settings-page · api: 14 fns → /service-templates · components: 9
- **settings** (27 ficheros, 2256 líneas) · pages: settings-agenda-page, settings-ai-page, settings-apariencia-page, settings-assistant-page, settings-cleanup-page, settings-empresa-page, settings-inspection-templates-page, settings-integraciones-page, settings-inventory-categories-page, settings-inventory-configuration-page, settings-page, settings-screens-page, settings-service-templates-page, settings-shelves-page, settings-users-page · api: 8 fns → /settings · components: 7
- **shelves** (6 ficheros, 498 líneas) · pages: — · api: 7 fns → /shelves /work-orders · components: 3
- **supplierInvoices** (6 ficheros, 1045 líneas) · pages: — · api: 7 fns → /supplier-invoices · components: 4
- **supplierRectificationInvoices** (4 ficheros, 560 líneas) · pages: — · api: 4 fns → /supplier-rectification-invoices · components: 2
- **supplierReturns** (4 ficheros, 567 líneas) · pages: — · api: 6 fns → /supplier-returns · components: 2
- **suppliers** (18 ficheros, 1887 líneas) · pages: supplier-goods-receipt-detail-page, supplier-goods-receipts-page, supplier-invoice-detail-page, supplier-invoices-page, supplier-purchase-order-detail-page, supplier-purchase-orders-page, supplier-purchase-request-detail-page, supplier-purchase-requests-page, supplier-rectification-invoices-page, supplier-returns-page, suppliers-create-page, suppliers-list-page, suppliers-page · api: 2 fns → /suppliers · components: 3
- **timeEntries** (19 ficheros, 2821 líneas) · pages: time-tracking-page · api: 8 fns → /time-entries · components: 13
- **tv** (13 ficheros, 2247 líneas) · pages: tv-page · api: 7 fns → /display-screens /display · components: 4
- **users** (3 ficheros, 842 líneas) · pages: — · api: 5 fns → /users · components: 1
- **vehicles** (9 ficheros, 1520 líneas) · pages: vehicle-detail-page, vehicles-page · api: 6 fns → /vehicles · components: 4
- **workOrderInspections** (14 ficheros, 1519 líneas) · pages: — · api: 11 fns → /work-orders · components: 11
- **workOrderParts** (6 ficheros, 902 líneas) · pages: — · api: 5 fns → /work-orders · components: 4
- **workOrderServices** (39 ficheros, 6905 líneas) · pages: — · api: 17 fns → /work-orders · components: 28
- **workOrders** (54 ficheros, 7261 líneas) · pages: work-order-detail-page · api: 13 fns → /work-orders · components: 31
- **workflow** (36 ficheros, 6099 líneas) · pages: workflow-page · api: 19 fns → /shop-day /work-slots /appointments /work-orders /users · components: 21

## UI compartida

- `src/components/ui/` (primitivas shadcn): alert-dialog.tsx, badge-number.tsx, badge.tsx, button.tsx, dialog.tsx, drawer.tsx, dropdown-menu.tsx, form.test.tsx, form.tsx, input.tsx, label.tsx, popover.tsx, select.tsx, sheet.tsx, skeleton.tsx, switch.tsx, table.tsx, tabs.tsx, textarea.tsx
- `src/shared/ui/` (componentes de app): adaptive-drawer.test.tsx, adaptive-drawer.tsx, add-button.tsx, app-alert-context.ts, app-alert-modal.tsx, app-alert-provider.tsx, app-shell/create-action-button.tsx, app-shell/mobile-bottom-nav.tsx, app-shell/mobile-create-actions.tsx, app-shell/mobile-detail-topbar.tsx, app-shell/navigation.ts, app-shell/sidebar.tsx, app-shell/topbar.test.tsx, app-shell/topbar.tsx, app-shell/use-lock-document-scroll.test.ts, app-shell/use-lock-document-scroll.ts, app-update-notice.tsx, char-count.test.tsx, char-count.tsx, collapsible-section.test.tsx, collapsible-section.tsx, duration-input.tsx, entity-badge.tsx, entity-picker.test.tsx, entity-picker.tsx, form-modal.tsx, install-app.tsx, ios-install-dialog.tsx, kanban/kanban-board.tsx, kanban/kanban-card.tsx, kanban/kanban-column.tsx, kanban/types.ts, list-page-header.tsx, page-container.tsx, page-surface.tsx, page-toolbar.tsx, responsive-modal-error.test.tsx, responsive-modal.test.tsx, responsive-modal.tsx, section-page-layout.tsx, section-with-subnav-layout.tsx, side-panel.tsx, states.tsx, status-badge.tsx, time-input.test.tsx, time-input.tsx, toast-context.ts, toast.tsx, use-app-alert.ts, use-dirty-guard.ts, use-toast.ts
