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
- **agenda** (7 ficheros, 678 líneas) · pages: — · api: 5 fns → /agenda · components: 2
- **appointments** (18 ficheros, 2608 líneas) · pages: — · api: 7 fns → /appointments · components: 10
- **assistant** (97 ficheros, 8802 líneas) · pages: assistant-inbox-page · api: 16 fns → /assistant · components: 52
- **auth** (13 ficheros, 1323 líneas) · pages: login-page · api: 3 fns → /auth /me · components: 3
- **calendarIntegrations** (10 ficheros, 1497 líneas) · pages: — · api: 6 fns → /calendar-integrations · components: 4
- **customers** (10 ficheros, 1314 líneas) · pages: customer-detail-page, customers-page · api: 5 fns → /customers · components: 4
- **dashboard** (7 ficheros, 1453 líneas) · pages: dashboard-page · api: 4 fns → /dashboard · components: 4
- **documents** (8 ficheros, 564 líneas) · pages: documents-invoices-page, documents-page, documents-quotes-page, documents-rectifications-page, documents-repair-orders-page · api: 0 fns → — · components: 3
- **estimations** (8 ficheros, 605 líneas) · pages: — · api: 4 fns → /estimations /ai-settings · components: 3
- **goodsReceipts** (7 ficheros, 1151 líneas) · pages: — · api: 6 fns → /goods-receipts · components: 4
- **inspectionTemplates** (10 ficheros, 1269 líneas) · pages: inspection-templates-settings-page · api: 15 fns → /inspection-templates /inspection-template-sections /inspection-template-items · components: 5
- **inventory** (34 ficheros, 4119 líneas) · pages: inventory-item-detail-page, inventory-low-stock-page, inventory-materials-page, inventory-page, inventory-tires-page · api: 26 fns → /inventory · components: 20
- **maintenance** (7 ficheros, 684 líneas) · pages: — · api: 5 fns → /maintenance · components: 2
- **materials** (10 ficheros, 1121 líneas) · pages: — · api: 5 fns → /materials · components: 5
- **planning** (27 ficheros, 3844 líneas) · pages: — · api: 17 fns → /capacity /work-orders /bays /work-slots · components: 12
- **purchaseOrders** (11 ficheros, 1129 líneas) · pages: — · api: 6 fns → /purchase-orders · components: 6
- **purchaseRequests** (13 ficheros, 1515 líneas) · pages: — · api: 6 fns → /purchase-requests · components: 8
- **schedule** (14 ficheros, 2864 líneas) · pages: schedule-page · api: 0 fns → — · components: 10
- **serviceTemplates** (21 ficheros, 2353 líneas) · pages: service-templates-settings-page · api: 14 fns → /service-templates · components: 15
- **settings** (40 ficheros, 3226 líneas) · pages: settings-agenda-page.test, settings-agenda-page, settings-ai-page, settings-apariencia-page.test, settings-apariencia-page, settings-assistant-page, settings-cleanup-page.test, settings-cleanup-page, settings-empresa-page.test, settings-empresa-page, settings-inspection-templates-page, settings-integraciones-fluids.test, settings-integraciones-page, settings-inventory-categories-page, settings-inventory-configuration-page, settings-page, settings-screens-page, settings-service-templates-page, settings-shelves-page, settings-users-page · api: 8 fns → /settings · components: 8
- **shelves** (9 ficheros, 613 líneas) · pages: — · api: 7 fns → /shelves /work-orders · components: 4
- **supplierInvoices** (16 ficheros, 1699 líneas) · pages: — · api: 7 fns → /supplier-invoices · components: 9
- **supplierRectificationInvoices** (6 ficheros, 795 líneas) · pages: — · api: 4 fns → /supplier-rectification-invoices · components: 3
- **supplierReturns** (6 ficheros, 720 líneas) · pages: — · api: 6 fns → /supplier-returns · components: 3
- **suppliers** (21 ficheros, 1896 líneas) · pages: supplier-goods-receipt-detail-page, supplier-goods-receipts-page, supplier-invoice-detail-page, supplier-invoices-page, supplier-purchase-order-detail-page, supplier-purchase-orders-page, supplier-purchase-request-detail-page, supplier-purchase-requests-page, supplier-rectification-invoices-page, supplier-returns-page, suppliers-create-page, suppliers-list-page, suppliers-page · api: 2 fns → /suppliers · components: 4
- **timeEntries** (24 ficheros, 3282 líneas) · pages: time-tracking-page · api: 8 fns → /time-entries · components: 15
- **tv** (16 ficheros, 2385 líneas) · pages: tv-page · api: 7 fns → /display-screens /display · components: 5
- **users** (8 ficheros, 1119 líneas) · pages: — · api: 5 fns → /users · components: 4
- **vehicleFluids** (38 ficheros, 5144 líneas) · pages: — · api: 8 fns → /vehicle-fluids · components: 19
- **vehicles** (12 ficheros, 1752 líneas) · pages: vehicle-detail-page, vehicles-page · api: 6 fns → /vehicles · components: 5
- **workOrderInspections** (15 ficheros, 1620 líneas) · pages: — · api: 11 fns → /work-orders · components: 12
- **workOrderParts** (8 ficheros, 1031 líneas) · pages: — · api: 5 fns → /work-orders · components: 4
- **workOrderServices** (46 ficheros, 7540 líneas) · pages: — · api: 17 fns → /work-orders · components: 31
- **workOrders** (67 ficheros, 9104 líneas) · pages: work-order-detail-page · api: 13 fns → /work-orders · components: 39
- **workflow** (46 ficheros, 6644 líneas) · pages: workflow-page · api: 19 fns → /shop-day /work-slots /appointments /work-orders /users · components: 25

## UI compartida

- `src/components/ui/` (primitivas shadcn): alert-dialog.tsx, badge-number.tsx, badge.tsx, button.tsx, dialog.tsx, drawer.tsx, dropdown-menu.tsx, form.test.tsx, form.tsx, input.tsx, label.tsx, popover.tsx, select.tsx, sheet.test.tsx, sheet.tsx, skeleton.tsx, switch.tsx, table.tsx, tabs.tsx, textarea.tsx
- `src/shared/ui/` (componentes de app): adaptive-drawer.test.tsx, adaptive-drawer.tsx, add-button.tsx, app-alert-context.ts, app-alert-modal.tsx, app-alert-provider.tsx, app-shell/create-action-button.tsx, app-shell/mobile-bottom-nav.tsx, app-shell/mobile-create-actions.tsx, app-shell/mobile-detail-topbar.tsx, app-shell/navigation.ts, app-shell/sidebar.tsx, app-shell/topbar.test.tsx, app-shell/topbar.tsx, app-shell/use-lock-document-scroll.test.ts, app-shell/use-lock-document-scroll.ts, app-update-notice.test.tsx, app-update-notice.tsx, char-count.test.tsx, char-count.tsx, collapsible-section.test.tsx, collapsible-section.tsx, date-input.test.tsx, date-input.tsx, draft-restored-notice.test.tsx, draft-restored-notice.tsx, duration-input.tsx, entity-badge.tsx, entity-picker-sheet.tsx, entity-picker.test.tsx, entity-picker.tsx, form-entity-picker.tsx, form-error-boundary.tsx, form-modal.tsx, install-app.tsx, ios-install-dialog.tsx, kanban/kanban-board.tsx, kanban/kanban-card.tsx, kanban/kanban-column.tsx, kanban/types.ts, list-page-header.tsx, modal-navigation-guard.test.tsx, modal-navigation-guard.tsx, number-form-field.tsx, page-container.tsx, page-surface.tsx, page-toolbar.tsx, picker-placeholder.tsx, responsive-modal-draft.test.tsx, responsive-modal-error.test.tsx, responsive-modal-stability.test.tsx, responsive-modal.test.tsx, responsive-modal.tsx, section-page-layout.tsx, section-with-subnav-layout.tsx, side-panel.tsx, states.tsx, status-badge.tsx, time-input.test.tsx, time-input.tsx, toast-context.ts, toast.tsx, use-app-alert.ts, use-dirty-guard.ts, use-toast.ts
