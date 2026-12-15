<!-- GENERADO por scripts/docs/generate.mjs desde apps/backend/src/**/*.controller.ts. NO EDITAR A MANO. -->
# API · índice de endpoints

Total: 303 endpoints en 47 controladores. Sin prefijo global (en producción el proxy añade `/api`).

Formato: `MÉTODO ruta roles handler body:Dto ⚠flags :línea`. Roles: SA=SUPERADMIN (implica A), A=ADMIN, AD=ADMINISTRATION, R=RECEPTIONIST, M=MECHANIC, *=cualquier usuario autenticado.
Flags: `PÚBLICO` sin JwtAuthGuard · `sin-Tenant` sin TenantGuard · `cualquier-rol` sin @Roles efectivo · `body-sin-validar` @Body sin ValidationPipe (no hay pipe global).
Detalle de contratos (payloads/respuestas): `apps/backend/API_REFERENCE.md` (manual, puede ir por detrás) y los DTO en `src/<módulo>/dto/`.

### Resumen de flags (29)

- GET / → PÚBLICO
- POST /auth/register → PÚBLICO
- POST /auth/login → PÚBLICO
- POST /auth/refresh → PÚBLICO
- POST /auth/logout → PÚBLICO
- GET /dashboard/config → cualquier-rol
- PUT /dashboard/config → cualquier-rol
- POST /dashboard/config/reset → cualquier-rol
- GET /dashboard/data → cualquier-rol
- GET /display/:token/today → PÚBLICO
- GET /display/:token/logo.png → PÚBLICO
- GET /me → sin-Tenant
- GET /public/pwa/:key/manifest.webmanifest → PÚBLICO
- GET /public/pwa/:key/icons/:file → PÚBLICO
- GET /public/pwa/:key/logo.png → PÚBLICO
- GET /settings/appearance → cualquier-rol
- GET /time-entries/history/report → cualquier-rol
- GET /time-entries/history → cualquier-rol
- GET /time-entries → cualquier-rol
- PATCH /time-entries/:id/stop → cualquier-rol
- PATCH /time-entries/:id → cualquier-rol
- DELETE /time-entries/:id → cualquier-rol
- GET /work-orders → cualquier-rol
- GET /work-orders/:id/procurement-summary → cualquier-rol
- GET /work-orders/:id → cualquier-rol
- POST /work-orders → cualquier-rol
- PUT /work-orders/:id/consent → cualquier-rol
- PATCH /work-orders/:id → cualquier-rol
- GET /work-orders/:id/status-history → cualquier-rol

## /agenda/events  ·  src/agenda/agenda.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /agenda/events                                     A,R,AD,M   list body:ListAgendaEventsQueryDto  :28
POST   /agenda/events                                     A,R,AD     create body:CreateAgendaEventDto  :38
PATCH  /agenda/events/:id                                 A,R,AD     update body:UpdateAgendaEventDto  :48
PATCH  /agenda/events/:id/metadata                        A,R,AD     updateMetadata body:UpdateAgendaEventDto  :59
DELETE /agenda/events/:id                                 A,R,AD     remove  :70
```

## /  ·  src/app.controller.ts  ·  guards: —
```
GET    /                                                  *          getHello  ⚠ PÚBLICO  :8
```

## /appointments  ·  src/appointments/appointments.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /appointments                                      A,R,AD,M   list body:ListAppointmentsQueryDto  :49
GET    /appointments/:id                                  A,R,AD,M   get  :58
POST   /appointments                                      A,R,AD     create body:CreateAppointmentDto  :64
PATCH  /appointments/:id                                  A,R,AD     update body:UpdateAppointmentDto  :74
PATCH  /appointments/:id/status                           A,R,AD     setStatus body:UpdateAppointmentStatusDto  :85
DELETE /appointments/:id                                  A,R,AD     remove  :95
POST   /appointments/:id/receive                          A,R,AD     receive body:ConvertAppointmentToWorkOrderDto  :102
POST   /appointments/:id/split                            A,R,AD     split body:SplitAppointmentJobsDto  :119
POST   /appointments/:id/convert-to-work-order            A,R,AD     convertToWorkOrder body:ConvertAppointmentToWorkOrderDto  :131
```

## /assistant  ·  src/assistant/assistant.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /assistant/capabilities                            M,R,AD,A   capabilities  :83
GET    /assistant/lookup/work-orders                      M,R,AD,A   lookupWorkOrders body:LookupQueryDto  :93
GET    /assistant/lookup/vehicles                         R,A        lookupVehicles body:LookupQueryDto  :106
GET    /assistant/settings                                A          getSettings  :118
PATCH  /assistant/settings                                A          updateSettings body:UpdateAssistantSettingsDto  :124
POST   /assistant/settings/test                           A          testSettings  :134
POST   /assistant/drafts                                  M,R,AD,A   createDraft body:CreateDraftDto  :145
POST   /assistant/drafts/:id/redictate                    M,R,AD,A   redictate body:RedictateDraftDto  :159
GET    /assistant/drafts                                  M,R,AD,A   listDrafts body:ListDraftsQueryDto  :173
GET    /assistant/drafts/:id                              M,R,AD,A   getDraft  :183
PATCH  /assistant/drafts/:id                              M,R,AD,A   updateDraft body:UpdateDraftDto  :193
POST   /assistant/drafts/:id/confirm                      M,R,AD,A   confirm  :204
POST   /assistant/drafts/:id/approve                      A          approve  :214
POST   /assistant/drafts/:id/reject                       A          reject body:RejectDraftDto  :224
POST   /assistant/drafts/:id/discard                      M,R,AD,A   discard  :235
```

## /auth  ·  src/auth/auth.controller.ts  ·  guards: —
```
POST   /auth/register                                     *          register body:RegisterDto  ⚠ PÚBLICO  :40
POST   /auth/login                                        *          login body:LoginDto  ⚠ PÚBLICO  :51
POST   /auth/refresh                                      *          refresh body:RefreshDto  ⚠ PÚBLICO  :83
POST   /auth/logout                                       *          logout  ⚠ PÚBLICO  :107
```

## /calendar-integrations  ·  src/calendar-integrations/calendar-integrations.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /calendar-integrations                             A          list  :39
POST   /calendar-integrations/icloud                      A          connectIcloud body:ConnectIcloudDto  :44
PATCH  /calendar-integrations/calendars/:id               A          updateCalendar body:UpdateIntegrationCalendarDto  :53
POST   /calendar-integrations/import/preview              A          previewImport body:CalendarImportPreviewDto  :64
POST   /calendar-integrations/import/apply                A          applyImport body:CalendarImportApplyDto  :74
DELETE /calendar-integrations/:id                         A          disconnect  :85
```

## /  ·  src/capacity/capacity.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A,R,AD,M
```
GET    /capacity/resources                                A,R,AD,M   resources  :47
GET    /capacity/days                                     A,R,AD,M   days body:CapacityDaysQueryDto  :53
GET    /capacity/suggestions                              A,R,AD,M   suggestions body:CapacitySuggestQueryDto  :59
GET    /capacity/day-plan                                 A,R,AD,M   dayPlan body:CapacityDayPlanQueryDto  :77
POST   /capacity/check-placements                         A,R,AD,M   checkPlacements body:CheckPlacementsDto  :93
GET    /bays                                              A,R,AD,M   listBays  :115
POST   /bays                                              A          createBay body:CreateBayDto  :120
PATCH  /bays/:id                                          A          updateBay body:UpdateBayDto  :126
```

## /customers  ·  src/customers/customers.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /customers                                         A,M        list  :27
GET    /customers/:id                                     A,M        findOne  :37
POST   /customers                                         A          create body:CreateCustomerDto  :43
PATCH  /customers/:id                                     A          update body:UpdateCustomerDto  :53
DELETE /customers/:id                                     A          remove  :64
```

## /dashboard  ·  src/dashboard/dashboard.controller.ts  ·  guards: Jwt+Tenant
```
GET    /dashboard/config                                  *          getConfig  ⚠ cualquier-rol  :28
PUT    /dashboard/config                                  *          updateConfig body:UpdateDashboardConfigDto  ⚠ cualquier-rol  :40
POST   /dashboard/config/reset                            *          resetConfig  ⚠ cualquier-rol  :55
GET    /dashboard/data                                    *          getData body:GetDashboardDataQueryDto  ⚠ cualquier-rol  :67
```

## /display-screens  ·  src/display-screens/display-screens.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /display-screens                                   A          list  :34
POST   /display-screens                                   A          create body:CreateDisplayScreenDto  :39
PATCH  /display-screens/:id                               A          update body:UpdateDisplayScreenDto  :48
POST   /display-screens/:id/regenerate                    A          regenerate  :57
DELETE /display-screens/:id                               A          revoke  :62
```

## /display  ·  src/display-screens/display-screens.controller.ts  ·  guards: —
```
GET    /display/:token/today                              *          today  ⚠ PÚBLICO  :73
GET    /display/:token/logo.png                           *          logo  ⚠ PÚBLICO  :79
```

## /  ·  src/estimations/estimations.controller.ts  ·  guards: Jwt+Tenant+Roles
```
POST   /estimations                                       A,R,AD,M   estimate body:EstimateRequestDto  :29
GET    /ai-settings                                       A          getAiSettings  :38
PATCH  /ai-settings                                       A          updateAiSettings body:UpdateAiSettingsDto  :44
POST   /ai-settings/test                                  A          testAiSettings  :53
```

## /goods-receipts  ·  src/goods-receipts/goods-receipts.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /goods-receipts                                    A,M        list  :26
GET    /goods-receipts/:id                                A,M        getOne  :32
POST   /goods-receipts                                    A          create body:CreateGoodsReceiptDto  :38
PATCH  /goods-receipts/:id                                A          update body:UpdateGoodsReceiptDto  :48
POST   /goods-receipts/:id/confirm                        A          confirm  :59
DELETE /goods-receipts/:id                                A          remove  :65
```

## /inspection-template-items  ·  src/inspections/inspection-template-items.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
PATCH  /inspection-template-items/:itemId                 A          updateItem body:UpdateInspectionTemplateItemDto  :26
DELETE /inspection-template-items/:itemId                 A          deleteItem  :36
```

## /inspection-template-sections  ·  src/inspections/inspection-template-sections.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
POST   /inspection-template-sections/:sectionId/items     A          createItem body:CreateInspectionTemplateItemDto  :20
POST   /inspection-template-sections/:sectionId/items/reorder A          reorderItems body:ReorderEntitiesDto  :30
```

## /inspection-templates  ·  src/inspections/inspection-templates.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /inspection-templates                              A          list body:ListInspectionTemplatesQueryDto  :34
POST   /inspection-templates                              A          create body:CreateInspectionTemplateDto  :43
GET    /inspection-templates/:id                          A          getById  :52
PATCH  /inspection-templates/:id                          A          update body:UpdateInspectionTemplateDto  :57
POST   /inspection-templates/:id/archive                  A          archive  :67
POST   /inspection-templates/:id/unarchive                A          unarchive  :72
DELETE /inspection-templates/:id                          A          remove  :77
POST   /inspection-templates/:id/sections                 A          createSection body:CreateInspectionTemplateSectionDto  :82
PATCH  /inspection-templates/:id/sections/:sectionId      A          updateSection body:UpdateInspectionTemplateSectionDto  :92
DELETE /inspection-templates/:id/sections/:sectionId      A          deleteSection  :108
POST   /inspection-templates/:id/sections/reorder         A          reorderSections body:ReorderEntitiesDto  :121
```

## /work-orders/:workOrderId/services/:serviceId/inspections  ·  src/inspections/service-work-order-inspections.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
POST   /work-orders/:workOrderId/services/:serviceId/inspections/from-template A          createFromTemplate body:ApplyInspectionTemplateDto  :26
DELETE /work-orders/:workOrderId/services/:serviceId/inspections/:inspectionId A          unlink  :42
```

## /work-orders/:workOrderId/inspections  ·  src/inspections/work-order-inspections.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /work-orders/:workOrderId/inspections              A,M,R,AD   list  :34
POST   /work-orders/:workOrderId/inspections/from-template A          createFromTemplate body:ApplyInspectionTemplateDto  :43
DELETE /work-orders/:workOrderId/inspections/:inspectionId A          remove  :57
PATCH  /work-orders/:workOrderId/inspections/:inspectionId A,M        update body:UpdateWorkOrderInspectionDto  :70
PATCH  /work-orders/:workOrderId/inspections/:inspectionId/items/:itemId A,M        updateItem body:UpdateWorkOrderInspectionItemDto  :87
POST   /work-orders/:workOrderId/inspections/:inspectionId/items/:itemId/reset A,M        resetItem  :108
POST   /work-orders/:workOrderId/inspections/:inspectionId/complete A,M        complete  :124
POST   /work-orders/:workOrderId/inspections/:inspectionId/uncomplete A,M        uncomplete  :140
GET    /work-orders/:workOrderId/inspections/:inspectionId/summary A,M,R,AD   getSummary  :154
```

## /inventory  ·  src/inventory/inventory.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /inventory                                         A,M        list  :37
GET    /inventory/search                                  A,M        search body:SearchInventoryDto  :43
GET    /inventory/pending-normalization                   A,M        pendingNormalization  :53
POST   /inventory/:materialId/adjust                      A          adjust body:AdjustInventoryDto  :59
GET    /inventory/categories                              A,M        listCategories  :70
POST   /inventory/categories                              A          createCategory body:CreateInventoryCategoryDto  :76
PATCH  /inventory/categories/:id                          A          updateCategory body:UpdateInventoryCategoryDto  :86
DELETE /inventory/categories/:id                          A          removeCategory  :97
GET    /inventory/subcategories                           A,M        listSubcategories  :103
POST   /inventory/subcategories                           A          createSubcategory body:CreateInventorySubcategoryDto  :112
PATCH  /inventory/subcategories/:id                       A          updateSubcategory body:UpdateInventorySubcategoryDto  :122
DELETE /inventory/subcategories/:id                       A          removeSubcategory  :133
GET    /inventory/settings                                A,M        getInventorySettings  :139
PUT    /inventory/settings                                A          updateInventorySettings body:UpdateTenantInventorySettingsDto  :145
GET    /inventory/categories/:id/settings                 A,M        getCategorySettings  :155
PUT    /inventory/categories/:id/settings                 A          updateCategorySettings body:UpdateInventoryScopeSettingsDto  :161
GET    /inventory/subcategories/:id/settings              A,M        getSubcategorySettings  :172
PUT    /inventory/subcategories/:id/settings              A          updateSubcategorySettings body:UpdateInventoryScopeSettingsDto  :181
POST   /inventory/opening-balance                         A          openingBalance body:CreateOpeningBalanceDto  :192
GET    /inventory/low-stock                               A,M        lowStock  :202
GET    /inventory/items/:id/suggested-sale-price          A,M        suggestedSalePrice  :208
GET    /inventory/items/:id/suppliers                     A,M        listSupplierProducts  :222
GET    /inventory/items/:id/movements                     A,M        listMovements  :231
POST   /inventory/items/:id/suppliers                     A          createSupplierProduct body:CreateSupplierProductDto  :237
PATCH  /inventory/items/:id/suppliers/:supplierProductId  A          updateSupplierProduct body:UpdateSupplierProductDto  :252
DELETE /inventory/items/:id/suppliers/:supplierProductId  A          removeSupplierProduct  :269
```

## /maintenance  ·  src/maintenance/maintenance.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: SA
```
GET    /maintenance/summary                               SA         summary  :21
POST   /maintenance/purge                                 SA         purge body:PurgeDataDto  :26
GET    /maintenance/work-orders/:id/impact                SA         workOrderImpact  :31
POST   /maintenance/work-orders/:id/force-delete          SA         forceDeleteWorkOrder body:ForceDeleteWorkOrderDto  :36
POST   /maintenance/documents/:type/:id/force-delete      SA         forceDeleteDocument  :47
```

## /materials  ·  src/materials/materials.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /materials                                         A          list  :29
POST   /materials                                         A          create body:CreateMaterialDto  :34
POST   /materials/sku-preview                             A          previewSku body:PreviewMaterialSkuDto  :43
PATCH  /materials/:id                                     A          update body:UpdateMaterialDto  :52
DELETE /materials/:id                                     A          remove  :62
```

## /me  ·  src/me.controller.ts  ·  guards: —
```
GET    /me                                                SA,A,R,AD,M me  :16
```

## /me  ·  src/me/me.controller.ts  ·  guards: —
```
GET    /me                                                SA,A,R,AD,M me  ⚠ sin-Tenant  :14
```

## /purchase-orders  ·  src/purchase-orders/purchase-orders.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /purchase-orders                                   A,M        list  :26
GET    /purchase-orders/:id                               A,M        getOne  :32
POST   /purchase-orders                                   A          create body:CreatePurchaseOrderDto  :38
PATCH  /purchase-orders/:id                               A          update body:UpdatePurchaseOrderDto  :48
POST   /purchase-orders/:id/confirm                       A          confirm  :59
DELETE /purchase-orders/:id                               A          remove  :65
```

## /purchase-requests  ·  src/purchase-requests/purchase-requests.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /purchase-requests                                 A,M        list  :29
GET    /purchase-requests/:id                             A,M        getOne  :35
POST   /purchase-requests                                 A,M        create body:CreatePurchaseRequestDto  :41
PATCH  /purchase-requests/:id                             A,M        update body:UpdatePurchaseRequestDto  :51
DELETE /purchase-requests/:id                             A          remove  :62
POST   /purchase-requests/:id/convert-to-purchase-order   A          convertToPurchaseOrder body:ConvertPurchaseRequestDto  :68
```

## /push  ·  src/push/push.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /push/config                                       A,R,AD,M   getConfig  :48
POST   /push/subscriptions                                A,R,AD,M   subscribe body:SubscribePushDto  :54
DELETE /push/subscriptions                                A,R,AD,M   unsubscribe body:UnsubscribePushDto  :65
GET    /push/subscriptions                                A,R,AD,M   list body:ListSubscriptionsQueryDto  :75
DELETE /push/subscriptions/all                            A,R,AD,M   removeAll  :86
DELETE /push/subscriptions/:id                            A,R,AD,M   removeOne  :95
GET    /push/preferences                                  A,R,AD,M   getPreferences  :105
PUT    /push/preferences                                  A,R,AD,M   updatePreferences body:UpdatePushPreferencesDto  :114
POST   /push/test                                         A,R,AD,M   test  :124
```

## /service-templates  ·  src/service-templates/service-templates.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /service-templates                                 A          list body:ListServiceTemplatesQueryDto  :35
POST   /service-templates                                 A          create body:CreateServiceTemplateDto  :44
GET    /service-templates/:id                             A          getById  :53
PATCH  /service-templates/:id                             A          update body:UpdateServiceTemplateDto  :58
POST   /service-templates/:id/duplicate                   A          duplicate  :68
POST   /service-templates/:id/archive                     A          archive  :73
POST   /service-templates/:id/unarchive                   A          unarchive  :78
DELETE /service-templates/:id                             A          remove  :83
POST   /service-templates/:id/labors                      A          createLabor body:CreateServiceTemplateLaborDto  :88
PATCH  /service-templates/:id/labors/:laborId             A          updateLabor body:UpdateServiceTemplateLaborDto  :98
DELETE /service-templates/:id/labors/:laborId             A          removeLabor  :109
POST   /service-templates/:id/parts                       A          createPart body:CreateServiceTemplatePartDto  :118
PATCH  /service-templates/:id/parts/:partId               A          updatePart body:UpdateServiceTemplatePartDto  :128
DELETE /service-templates/:id/parts/:partId               A          removePart  :139
```

## /public/pwa  ·  src/settings/public-pwa.controller.ts  ·  guards: —
```
GET    /public/pwa/:key/manifest.webmanifest              *          manifest  ⚠ PÚBLICO  :39
GET    /public/pwa/:key/icons/:file                       *          icon  ⚠ PÚBLICO  :77
GET    /public/pwa/:key/logo.png                          *          logo  ⚠ PÚBLICO  :95
```

## /settings  ·  src/settings/settings.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /settings                                          A          get  :51
GET    /settings/appearance                               *          getAppearance  ⚠ cualquier-rol  :56
GET    /settings/labor-defaults                           A,M,R,AD   getLaborDefaults  :67
PUT    /settings                                          A          update body:UpdateTenantSettingsDto  :73
PUT    /settings/logo                                     A          uploadLogo  :83
DELETE /settings/logo                                     A          deleteLogo  :94
PATCH  /settings/branding                                 A          updateBranding body:UpdateBrandingDto  :103
```

## /  ·  src/shelves/shelves.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A,R,AD,M
```
GET    /shelves                                           A,R,AD,M   list  :47
POST   /shelves                                           A          create body:CreateShelfDto  :52
PATCH  /shelves/:id                                       A          update body:UpdateShelfDto  :58
DELETE /shelves/:id                                       A          remove  :68
GET    /work-orders/:workOrderId/shelf                    A,R,AD,M   getAssignment  :74
POST   /work-orders/:workOrderId/shelf                    A,R,AD     assign body:AssignShelfDto  :82
PATCH  /work-orders/:workOrderId/shelf                    A,R,AD     updateAssignment body:UpdateShelfAssignmentDto  :92
DELETE /work-orders/:workOrderId/shelf                    A,R,AD     release  :102
POST   /work-orders/:workOrderId/shelf/pickup-note        A,R,AD,M   addPickupNote body:ShelfPickupNoteDto  :111
```

## /shop-day  ·  src/shop-day/shop-day.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A,R,AD,M
```
GET    /shop-day                                          A,R,AD,M   getDay body:ShopDayQueryDto  :49
GET    /shop-day/organizer                                A,R,AD     organizer  :55
POST   /shop-day/auto-plan                                A,R,AD     autoPlan body:AutoPlanDto  :62
PATCH  /shop-day/work-orders/:workOrderId/jobs/:serviceId A,R,AD,M   setJobDone body:SetJobDoneDto  :72
```

## /supplier-invoices  ·  src/supplier-invoices/supplier-invoices.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /supplier-invoices                                 A,M        list  :29
GET    /supplier-invoices/:id                             A,M        getOne  :35
POST   /supplier-invoices                                 A          create body:CreateSupplierInvoiceDto  :41
PATCH  /supplier-invoices/:id                             A          update body:UpdateSupplierInvoiceDto  :51
POST   /supplier-invoices/:id/link-receipts               A          linkReceipts body:LinkSupplierInvoiceReceiptsDto  :62
POST   /supplier-invoices/:id/reconcile                   A          reconcile  :73
DELETE /supplier-invoices/:id                             A          remove  :79
```

## /supplier-rectification-invoices  ·  src/supplier-rectification-invoices/supplier-rectification-invoices.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /supplier-rectification-invoices                   A,M        list  :28
GET    /supplier-rectification-invoices/:id               A,M        getOne  :34
POST   /supplier-rectification-invoices                   A          create body:CreateSupplierRectificationInvoiceDto  :40
PATCH  /supplier-rectification-invoices/:id               A          update body:UpdateSupplierRectificationInvoiceDto  :50
DELETE /supplier-rectification-invoices/:id               A          remove  :61
```

## /supplier-returns  ·  src/supplier-returns/supplier-returns.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /supplier-returns                                  A,M        list  :28
GET    /supplier-returns/:id                              A,M        getOne  :34
POST   /supplier-returns                                  A          create body:CreateSupplierReturnDto  :40
PATCH  /supplier-returns/:id                              A          update body:UpdateSupplierReturnDto  :50
POST   /supplier-returns/:id/confirm                      A          confirm  :61
DELETE /supplier-returns/:id                              A          remove  :67
```

## /suppliers  ·  src/suppliers/suppliers.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /suppliers                                         A,M        list  :27
POST   /suppliers                                         A          create body:CreateSupplierDto  :33
PATCH  /suppliers/:id                                     A          update body:UpdateSupplierDto  :43
DELETE /suppliers/:id                                     A          remove  :54
```

## /time-entries  ·  src/time-entries/time-entries.controller.ts  ·  guards: Jwt+Tenant
```
GET    /time-entries/history/report                       *          historyReport body:TimeEntryHistoryQueryDto  ⚠ cualquier-rol  :41
GET    /time-entries/history                              *          history body:TimeEntryHistoryQueryDto  ⚠ cualquier-rol  :65
GET    /time-entries                                      *          list  ⚠ cualquier-rol  :80
POST   /time-entries/start                                M,A,SA     startOwn body:StartOwnEntryDto  :97
PATCH  /time-entries/:id/stop                             *          stop  ⚠ cualquier-rol  :109
POST   /time-entries/admin                                R,AD,A,SA  adminCreate body:AdminCreateEntryDto  :118
PATCH  /time-entries/:id                                  *          adminUpdate body:UpdateEntryDto  ⚠ cualquier-rol  :130
DELETE /time-entries/:id                                  *          adminDelete  ⚠ cualquier-rol  :141
```

## /users/assignable  ·  src/users/users-assignable.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A,M
```
GET    /users/assignable                                  A,M        list  :15
```

## /users/me/work-order-card-prefs  ·  src/users/users-work-order-card-prefs.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A,M
```
GET    /users/me/work-order-card-prefs                    A,M        get  :22
PUT    /users/me/work-order-card-prefs                    A,M        update body:UpdateWorkOrderCardPrefsDto  :27
POST   /users/me/work-order-card-prefs/reset              A,M        reset  :41
PUT    /users/me/work-order-card-prefs/workflow-ui        A,M        updateWorkflowUi body:UpdateWorkflowUiPrefsDto  :49
POST   /users/me/work-order-card-prefs/workflow-ui/reset  A,M        resetWorkflowUi  :59
```

## /users  ·  src/users/users.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: SA
```
GET    /users                                             SA         list  :31
POST   /users                                             SA         create body:CreateTenantUserDto  :36
PATCH  /users/:id                                         SA         update body:UpdateTenantUserDto  :45
DELETE /users/:id                                         SA         remove  :55
```

## /vehicle-fluids  ·  src/vehicle-fluids/vehicle-fluids.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /vehicle-fluids                                    A,R,AD,M   list body:FluidsPlateQueryDto  :58
GET    /vehicle-fluids/images/:source/:productId          A,R,AD,M   image body:FluidImageParamsDto|FluidsPlateQueryDto  :71
POST   /vehicle-fluids/lookup                             A,R,M      lookup body:LookupFluidsDto  :101
POST   /vehicle-fluids/select                             A,R,M      select body:SelectFluidsDto  :110
GET    /vehicle-fluids/iada/makes                         A,R,M      iadaMakes body:IadaMakesQueryDto  :126
GET    /vehicle-fluids/iada/models                        A,R,M      iadaModels body:IadaModelsQueryDto  :135
GET    /vehicle-fluids/iada/types                         A,R,M      iadaTypes body:IadaTypesQueryDto  :144
POST   /vehicle-fluids/iada/select                        A,R,M      iadaSelect body:IadaSelectDto  :153
```

## /vehicles  ·  src/vehicles/vehicles.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /vehicles                                          A,M        list  :27
GET    /vehicles/plate-lookup                             A,M        lookupPlate  :37
GET    /vehicles/:id                                      A,M        findOne  :47
POST   /vehicles                                          A          create body:CreateVehicleDto  :53
PATCH  /vehicles/:id                                      A          update body:UpdateVehicleDto  :63
DELETE /vehicles/:id                                      A          remove  :74
```

## /work-orders/:workOrderId/parts  ·  src/work-order-parts/work-order-parts.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /work-orders/:workOrderId/parts                    A,M,R,AD   list  :28
POST   /work-orders/:workOrderId/parts                    A          create body:CreateWorkOrderPartDto  :37
PATCH  /work-orders/:workOrderId/parts/reorder            A          reorder body:ReorderWorkOrderPartsDto  :47
PATCH  /work-orders/:workOrderId/parts/:partId            A          update body:UpdateWorkOrderPartDto  :57
DELETE /work-orders/:workOrderId/parts/:partId            A          remove  :73
```

## /work-orders/:workOrderId/labors  ·  src/work-order-services/work-order-labors.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /work-orders/:workOrderId/labors                   A,M,R,AD   list  :30
POST   /work-orders/:workOrderId/labors                   A          create body:CreateWorkOrderLaborDto  :42
PATCH  /work-orders/:workOrderId/labors/reorder           A          reorder body:ReorderWorkOrderLaborsDto  :56
PATCH  /work-orders/:workOrderId/labors/:laborId          A          update body:UpdateWorkOrderLaborDto  :71
DELETE /work-orders/:workOrderId/labors/:laborId          A          remove  :87
```

## /work-orders/:workOrderId/services  ·  src/work-order-services/work-order-services.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A
```
GET    /work-orders/:workOrderId/services                 A,M,R,AD   listServices  :37
POST   /work-orders/:workOrderId/services                 A          createService body:CreateWorkOrderServiceDto  :46
POST   /work-orders/:workOrderId/services/from-template   A          applyTemplate body:ApplyServiceTemplateDto  :60
PATCH  /work-orders/:workOrderId/services/reorder         A          reorderServices body:ReorderWorkOrderServicesDto  :74
PATCH  /work-orders/:workOrderId/services/:serviceId      A          updateService body:UpdateWorkOrderServiceDto  :88
DELETE /work-orders/:workOrderId/services/:serviceId      A          deleteService body:DeleteWorkOrderServiceQueryDto  :104
POST   /work-orders/:workOrderId/services/:serviceId/save-as-template A          saveAsTemplate body:SaveServiceAsTemplateDto  :120
GET    /work-orders/:workOrderId/services/:serviceId/labors A,M,R,AD   listLabors  :136
POST   /work-orders/:workOrderId/services/:serviceId/labors A          createLabor body:CreateWorkOrderServiceLaborDto  :150
PATCH  /work-orders/:workOrderId/services/:serviceId/labors/reorder A          reorderLabors body:ReorderWorkOrderServiceLaborsDto  :166
PATCH  /work-orders/:workOrderId/services/:serviceId/labors/:laborId A          updateLabor body:UpdateWorkOrderServiceLaborDto  :182
DELETE /work-orders/:workOrderId/services/:serviceId/labors/:laborId A          deleteLabor  :200
```

## /work-orders  ·  src/work-orders/work-orders.controller.ts  ·  guards: Jwt+Tenant
```
GET    /work-orders                                       *          list  ⚠ cualquier-rol  :37
GET    /work-orders/:id/procurement-summary               *          getProcurementSummary  ⚠ cualquier-rol  :47
GET    /work-orders/:id                                   *          get  ⚠ cualquier-rol  :52
POST   /work-orders                                       *          create body:CreateWorkOrderDto  ⚠ cualquier-rol  :57
PUT    /work-orders/:id/consent                           *          captureConsent body:WorkOrderConsentSignatureDto  ⚠ cualquier-rol  :67
PATCH  /work-orders/:id                                   *          update body:UpdateWorkOrderDto  ⚠ cualquier-rol  :78
DELETE /work-orders/:id                                   A          remove  :88
PATCH  /work-orders/:id/status                            A,R,AD,M   updateStatus body:UpdateWorkOrderStatusDto  :95
GET    /work-orders/:id/status-history                    *          getStatusHistory  ⚠ cualquier-rol  :120
POST   /work-orders/:id/check-in                          A,R,AD,M   checkIn  :125
POST   /work-orders/:id/check-out                         A,R,AD     checkOut  :132
PATCH  /work-orders/:id/tags                              A,M        updateTags body:UpdateWorkOrderTagsDto  :143
POST   /work-orders/:id/invoice                           A          invoice  :155
```

## /work-orders/workflow  ·  src/work-orders/workflow/work-order-workflow.controller.ts  ·  guards: Jwt+Tenant+Roles
```
GET    /work-orders/workflow/columns                      A,R,AD,M   listColumns  :43
PUT    /work-orders/workflow/columns/order                A          reorderColumns body:ReorderWorkOrderColumnsDto  :49
PATCH  /work-orders/workflow/columns/:id                  A          updateColumn body:UpdateWorkOrderColumnDto  :59
GET    /work-orders/workflow/board                        A,R,AD,M   getBoard body:ListWorkflowBoardQueryDto  :70
POST   /work-orders/workflow/move                         A,R,AD,M   moveWorkOrder body:MoveWorkOrderWorkflowDto  :80
```

## /  ·  src/work-slots/work-slots.controller.ts  ·  guards: Jwt+Tenant+Roles  ·  roles clase: A,R,AD,M
```
GET    /work-slots                                        A,R,AD,M   list body:WorkSlotRangeQueryDto  :48
GET    /work-slots/backlog                                A,R,AD,M   backlog  :57
GET    /work-orders/:workOrderId/slots                    A,R,AD,M   listForWorkOrder  :62
PUT    /work-orders/:workOrderId/slots                    A,R,AD     syncForWorkOrder body:SyncWorkSlotsDto  :71
POST   /work-slots                                        A,R,AD     create body:CreateWorkSlotDto  :87
PATCH  /work-slots/:id                                    A,R,AD     update body:UpdateWorkSlotDto  :97
POST   /work-slots/:id/split                              A,R,AD     split  :108
POST   /work-slots/:id/auto-place                         A,R,AD     autoPlace  :118
POST   /work-slots/:id/unschedule                         A,R,AD     unschedule body:UnscheduleWorkSlotDto  :124
POST   /work-slots/:id/start                              A,R,AD,M   start  :135
POST   /work-slots/:id/pause                              A,R,AD,M   pause  :144
POST   /work-slots/:id/complete                           A,R,AD,M   complete  :153
DELETE /work-slots/:id                                    A,R,AD     remove  :162
```
