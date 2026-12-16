<!-- GENERADO por scripts/docs/generate.mjs desde apps/backend/prisma/schema.prisma. NO EDITAR A MANO. -->
# Modelo de datos · resumen

72 modelos, 45 enums. Fuente de verdad: `schema.prisma` (léelo solo para atributos exactos, índices o defaults).
Leyenda: `[T]` tiene tenantId (+relación Tenant) · `a→B` relación a B con FK `aId` · `a(fk)→B` FK con otro nombre · `?` opcional · `!u` único · se omiten id, createdAt, updatedAt y relaciones inversas (listas).

Modelos sin tenantId (aislamiento vía relación padre — revisar en cada query): Tenant, LoginThrottle, FluidProductImage

## Modelos

- **Tenant** [sin tenantId]: name:Str, settings→TenantSettings?, branding→TenantBranding?, tenantInventorySettings→TenantInventorySettings?
- **User** [T]: email:Str!u, displayName:Str?, password:Str, role:Role, isSchedulable:Bool, calendarColor:Str?, productivityPercent:Int, weeklySchedule:Json?, tokenVersion:Int
- **Customer** [T]: name:Str, customerType:CustomerType, companyName:Str?, nif:Str?, phone:Str?, phone2:Str?, email:Str?, address:Str?, city:Str?, province:Str?, postalCode:Str?, country:Str?, notes:Str?, isActive:Bool
- **Vehicle** [T]: plate:Str, brand:Str?, model:Str?, vin:Str?, year:Int?, color:Str?, fuelType:FuelType?, engineCc:Int?, engineType:Str?, notes:Str?, itvExpiryDate:Date?, insuranceExpiryDate:Date?, currentKm:Int?, customer→Customer · @@unique([tenantId,plate])
- **WorkOrder** [T]: internalNumber:Str, customerContactName:Str?, customerContactPhone:Str?, vehiclePlateText:Str?, vehicleBrandText:Str?, vehicleModelText:Str?, title:Str?, status:WorkOrderStatus, priority:WorkOrderPriority, tags:Str[], tagColors:Json, km:Int?, fuelLevel:Int?, notes:Str?, estimatedMinutes:Int, workedMinutes:Int, billedMinutes:Int, consentGiven:Bool, invoicedAt:Date?, invoiceNumber:Str?, invoicedByUserId:Str?, promisedAt:Date?, checkedInAt:Date?, checkedOutAt:Date?, statusChangedAt:Date, customer→Customer?, vehicle→Vehicle?, workOrderColumn→WorkOrderColumn?, consent→WorkOrderConsent? · @@unique([tenantId,internalNumber])
- **WorkOrderConsent** [T]: signatureImageDataUrl:Str, signatureMimeType:Str, signerName:Str?, signedAt:Date, captureMethod:WorkOrderConsentCaptureMethod, deviceMetadata:Json?, consentTextSnapshot:Str, workOrder→WorkOrder, capturedByUser→User?
- **WorkOrderColumn** [T]: name:Str, position:Int, isArchived:Bool, mappedStatus:WorkOrderStatus, alertAfterMinutes:Int? · @@unique([tenantId,mappedStatus])
- **WorkOrderStatusHistory** [T]: fromStatus:WorkOrderStatus?, toStatus:WorkOrderStatus, source:WorkOrderStatusChangeSource, reason:Str?, workOrder→WorkOrder, user→User?
- **UserWorkOrderCardPrefs** [T]: mode:WorkOrderCardMode, visibleFields:Json, fieldOrder:Json?, workflowViewMode:WorkflowViewMode, workflowListVisibleColumns:Json?, user→User · @@unique([tenantId,userId])
- **UserDashboardPrefs** [T]: layout:Json, user→User · @@unique([tenantId,userId])
- **TimeEntry** [T]: startedAt:Date, finishedAt:Date?, notes:Str?, workOrder→WorkOrder, user→User, workOrderService→WorkOrderService?, workOrderServiceLabor→WorkOrderServiceLabor?, workSlot→WorkSlot?
- **TenantBranding** [T]: appKey:Str!u, appShortName:Str?, logoVersion:Int, logoPng:Bytes?, icon192Png:Bytes?, icon512Png:Bytes?, maskable512Png:Bytes?, appleTouch180Png:Bytes?, favicon32Png:Bytes?, logoUpdatedAt:Date?, logoUpdatedByUserId:Str?
- **TenantSettings** [T]: workdayStartTime:Str, workdayEndTime:Str, slotMinutes:Int, agendaMode:AgendaMode, capacityMode:CapacityMode, defaultDailyCapacityMinutes:Int?, trackInventory:Bool, allowNegativeStock:Bool, timeZone:Str, weeklySchedule:Json?, parallelCapacity:Int, autoPlanEnabled:Bool, breakPolicy:BreakPolicy, boardHideClosedAfterDays:Int, tvShowCustomerName:Bool, tvRotationSeconds:Int, aiProvider:AiProvider, aiModel:Str?, aiBaseUrl:Str?, aiApiKeyEncrypted:Str?, aiApiKeyIv:Str?, aiApiKeyAuthTag:Str?, aiApiKeyPreview:Str?, brandColor:Str, ctaColor:Str, plateLookupAllowed:Bool, plateLookupEnabled:Bool, fluidsLookupAllowed:Bool, fluidsLookupEnabled:Bool, voiceAssistantEnabled:Bool, voiceAiAllowed:Bool, voiceSttProvider:VoiceSttProvider?, voiceSttModel:Str?, voiceSttApiKeyEncrypted:Str?, voiceSttApiKeyIv:Str?, voiceSttApiKeyAuthTag:Str?, voiceSttApiKeyPreview:Str?, companyName:Str?, companyCif:Str?, companyAddress:Str?, companyCity:Str?, companyPostalCode:Str?, companyProvince:Str?, companyPhone:Str?, companyEmail:Str?, companyLogoUrl:Str?, defaultIvaPercent:Dec, defaultLaborRate:Dec?, invoiceFooterText:Str?
- **ScheduleResource** [T]: type:ScheduleResourceType, refId:Str?, name:Str, isActive:Bool · @@unique([tenantId,type,refId])
- **Appointment** [T]: startAt:Date, endAt:Date, scheduledDate:Date?, customerContactName:Str?, customerContactPhone:Str?, vehiclePlateText:Str?, vehicleBrandText:Str?, vehicleModelText:Str?, title:Str, notes:Str?, status:AppointmentStatus, importKey:Str?, resource→ScheduleResource?, customer→Customer?, vehicle→Vehicle?, createdByUser→User, workOrder→WorkOrder?, sourceCalendarEvent→AgendaEvent? · @@unique([tenantId,importKey])
- **AppointmentJob** [T]: name:Str, description:Str?, durationMinutes:Int, position:Int, requiresBay:Bool, estimateSource:EstimateSource, estimateConfidence:Str?, appointment→Appointment, workSlot→WorkSlot?
- **CalendarIntegration** [T]: provider:CalendarIntegrationProvider, username:Str, encryptedPassword:Str, credentialIv:Str, credentialAuthTag:Str, status:CalendarIntegrationStatus, lastSyncAt:Date?, lastError:Str? · @@unique([tenantId,provider])
- **CalendarIntegrationCalendar** [T]: remoteHref:Str, displayName:Str, color:Str?, isEnabled:Bool, syncToken:Str?, lastSyncedAt:Date?, integration→CalendarIntegration · @@unique([tenantId,integrationId,remoteHref])
- **AgendaEvent** [T]: source:AgendaEventSource, eventType:AgendaEventType, blocksCapacity:Bool, title:Str, notes:Str?, startAt:Date, endAt:Date, allDay:Bool, color:Str?, remoteUid:Str?, remoteHref:Str?, remoteEtag:Str?, remoteUpdatedAt:Date?, importKey:Str?, remoteCalendar→CalendarIntegrationCalendar?, appointment→Appointment?, user→User?, bay→Bay? · @@unique([tenantId,remoteCalendarId,remoteHref]) @@unique([tenantId,importKey])
- **Bay** [T]: name:Str, type:BayType, isActive:Bool, position:Int · @@unique([tenantId,name])
- **WorkSlot** [T]: label:Str, startAt:Date?, endAt:Date?, scheduledDate:Date?, durationMinutes:Int, requiresBay:Bool, status:WorkSlotStatus, isPinned:Bool, waitingReason:WorkSlotWaitingReason?, notes:Str?, startedAt:Date?, completedAt:Date?, appointment→Appointment?, workOrder→WorkOrder?, mechanic→User?, bay→Bay?, createdBy(createdByUserId)→User?
- **DisplayScreen** [T]: name:Str, theme:DisplayScreenTheme, sizeInches:Int?, tokenHash:Str!u, tokenPreview:Str, lastSeenAt:Date?, revokedAt:Date?
- **JobEstimate** [T]: fingerprint:Str, jobName:Str, vehicleBrand:Str?, vehicleModel:Str?, vehicleYear:Int?, vehicleEngine:Str?, source:EstimateSource, minutes:Int, confidence:Str, requiresBay:Bool?, sampleSize:Int?, provider:Str?, modelName:Str?, assumptions:Str?, acceptedMinutes:Int?, appointmentJob→AppointmentJob?
- **Supplier** [T]: name:Str, taxId:Str, phone:Str?, email:Str?, address:Str?, city:Str?, postalCode:Str?, country:Str?, contactName:Str?, website:Str?, notes:Str?, isActive:Bool · @@unique([tenantId,taxId])
- **Material** [T]: sku:Str?, ean:Str?, manufacturerRef:Str?, name:Str, nameNormalized:Str?, brand:Str, unit:Str, location:Str?, description:Str?, type:InventoryItemType, salePriceBase:Dec?, marginOverridePercent:Dec?, taxOverridePercent:Dec?, discountOverridePercent:Dec?, discountOverrideAmount:Dec?, minStockOverride:Dec?, tireWidth:Int?, tireProfile:Int?, tireRim:Int?, tireLoadIndex:Int?, tireSpeedIndex:Str?, tireSeason:TireSeason?, pendingNormalization:Bool, isActive:Bool, category→InventoryCategory?, subcategory→InventorySubcategory?, inventoryItem→InventoryItem?
- **InventoryCategory** [T]: name:Str, position:Int · @@unique([tenantId,name])
- **InventorySubcategory** [T]: name:Str, position:Int, category→InventoryCategory · @@unique([tenantId,categoryId,name])
- **TenantInventorySettings** [T]: defaultTaxPercent:Dec, defaultMarginPercent:Dec, defaultDiscountPercent:Dec, defaultMinStock:Dec
- **InventoryCategorySettings** [T]: taxPercent:Dec?, marginPercent:Dec?, discountPercent:Dec?, minStock:Dec?, category→InventoryCategory · @@unique([tenantId,categoryId])
- **InventorySubcategorySettings** [T]: taxPercent:Dec?, marginPercent:Dec?, discountPercent:Dec?, minStock:Dec?, subcategory→InventorySubcategory · @@unique([tenantId,subcategoryId])
- **WorkOrderService** [T]: name:Str, isDefault:Bool, description:Str?, note:Str?, status:WorkOrderServiceStatus, tags:Str[], position:Int, estimatedMinutes:Int, workedMinutes:Int, billedMinutes:Int, workOrder→WorkOrder, serviceTemplate→ServiceTemplate?, workSlot→WorkSlot?
- **WorkOrderServiceLabor** [T]: position:Int, plannedDate:Date?, plannedPosition:Int?, name:Str, description:Str?, status:WorkOrderServiceLaborStatus, tags:Str[], tagColors:Json, estimatedMinutes:Int?, billedMinutes:Int?, rateSnapshot:Dec?, discountPercent:Dec?, discountAmount:Dec?, subtotalSnapshot:Dec?, completedAt:Date?, workOrder→WorkOrder, service→WorkOrderService?, mechanic→User?, completedBy(completedByUserId)→User?
- **WorkshopBoardDay** [T]: date:Date, revision:Int · @@unique([tenantId,date])
- **StagingSlot** [T]: code:Str, isActive:Bool · @@unique([tenantId,code])
- **WorkOrderStagingAssignment** [T]: kitStatus:StagingKitStatus, needsReview:Bool, pickupNote:Str?, pickupNotedAt:Date?, assignedAt:Date, releasedAt:Date?, workOrder→WorkOrder, stagingSlot→StagingSlot, pickupByUser→User?
- **WorkOrderPart** [T]: position:Int, isPlaceholder:Bool, placeholderLabel:Str?, placeholderCategory:Str?, placeholderRequired:Bool, nameSnapshot:Str, referenceSnapshot:Str?, unit:Str?, quantity:Dec, unitPriceSnapshot:Dec?, discountAmount:Dec?, subtotalSnapshot:Dec?, tags:Str[], tagColors:Json, stockEffect:WorkOrderPartStockEffect, costSnapshot:Dec?, supplierDiscountSnapshotPercent:Dec?, saleUnitPriceSnapshot:Dec?, saleDiscountPercent:Dec?, saleDiscountAmount:Dec?, workOrder→WorkOrder, service→WorkOrderService?, labor→WorkOrderServiceLabor?, inventoryItem→InventoryItem?, material→Material?, supplierSnapshot(supplierIdSnapshot)→Supplier?, inventoryMovement→InventoryMovement?
- **InventoryItem** [T]: onHand:Dec, reserved:Dec, lastCost:Dec?, averageCost:Dec?, material→Material · @@unique([tenantId,materialId])
- **InventoryMovement** [T]: reason:InventoryMovementReason, deltaOnHand:Dec, deltaReserved:Dec, quantity:Dec?, refType:Str?, refId:Str?, unitCostSnapshot:Dec?, note:Str?, material→Material, inventoryItem→InventoryItem
- **SupplierProduct** [T]: supplierReference:Str?, lastCost:Dec?, lastDiscountPercent:Dec?, preferred:Bool, supplier→Supplier, material→Material · @@unique([tenantId,supplierId,materialId])
- **PurchaseRequest** [T]: internalNumber:Str, status:PurchaseRequestStatus, notes:Str?, requestedAt:Date?, attachmentMeta:Json?, workOrder→WorkOrder?, vehicle→Vehicle? · @@unique([tenantId,internalNumber])
- **PurchaseRequestLine** [T]: description:Str, estimatedReference:Str?, quantity:Dec, orderedQuantity:Dec, receivedQuantity:Dec, notes:Str?, status:PurchaseRequestStatus, attachmentMeta:Json?, purchaseRequest→PurchaseRequest, workOrder→WorkOrder?, vehicle→Vehicle?, material→Material?
- **PurchaseOrder** [T]: internalNumber:Str, supplierOrderNumber:Str?, poNumber:Str?, status:PurchaseOrderStatus, notes:Str?, orderedAt:Date, confirmedAt:Date?, expectedAt:Date?, attachmentMeta:Json?, supplier→Supplier?, workOrder→WorkOrder?, vehicle→Vehicle? · @@unique([tenantId,internalNumber])
- **PurchaseOrderLine** [T]: quantity:Dec, receivedQuantity:Dec, unitCost:Dec?, supplierDiscountPercent:Dec?, supplierTaxPercent:Dec?, supplierReferenceSnapshot:Str?, estimatedReferenceSnapshot:Str?, oemReferenceSnapshot:Str?, nameSnapshot:Str, purchaseOrder→PurchaseOrder, workOrder→WorkOrder?, vehicle→Vehicle?, material→Material?, purchaseRequestLine→PurchaseRequestLine?
- **PurchaseRequestLineOrderLink** [T]: quantity:Dec, purchaseRequestLine→PurchaseRequestLine, purchaseOrderLine→PurchaseOrderLine · @@unique([tenantId,purchaseRequestLineId,purchaseOrderLineId])
- **GoodsReceipt** [T]: internalNumber:Str, supplierDeliveryNoteNumber:Str?, receiptNumber:Str?, receivedAt:Date, notes:Str?, attachmentMeta:Json?, supplier→Supplier?, purchaseOrder→PurchaseOrder?, workOrder→WorkOrder?, vehicle→Vehicle? · @@unique([tenantId,internalNumber])
- **GoodsReceiptLine** [T]: quantity:Dec, unitCost:Dec, supplierDiscountPercent:Dec?, supplierTaxPercent:Dec?, unitCostNet:Dec, totalNet:Dec, supplierReferenceSnapshot:Str?, oemReferenceSnapshot:Str?, nameSnapshot:Str, isUnexpected:Bool, goodsReceipt→GoodsReceipt, purchaseOrderLine→PurchaseOrderLine?, purchaseRequestLine→PurchaseRequestLine?, workOrder→WorkOrder?, vehicle→Vehicle?, material→Material?, inventoryMovement→InventoryMovement?
- **SupplierInvoice** [T]: internalNumber:Str, invoiceNumber:Str?, invoiceDate:Date, totalNet:Dec?, totalTax:Dec?, totalGross:Dec?, notes:Str?, attachmentMeta:Json?, receivedWithoutDeliveryNote:Bool, reconciliationStatus:SupplierInvoiceReconciliationStatus, reconciliationDiff:Json?, supplier→Supplier, workOrder→WorkOrder?, vehicle→Vehicle? · @@unique([tenantId,internalNumber])
- **SupplierInvoiceLine** [T]: quantity:Dec, unitCost:Dec, supplierDiscountPercent:Dec?, supplierTaxPercent:Dec?, unitCostNet:Dec, totalNet:Dec, supplierReferenceSnapshot:Str?, oemReferenceSnapshot:Str?, nameSnapshot:Str, supplierInvoice→SupplierInvoice, goodsReceiptLine→GoodsReceiptLine?, purchaseOrderLine→PurchaseOrderLine?, purchaseRequestLine→PurchaseRequestLine?, workOrder→WorkOrder?, vehicle→Vehicle?, material→Material?, inventoryMovement→InventoryMovement?
- **SupplierInvoiceReceipt** [T]: supplierInvoice→SupplierInvoice, goodsReceipt→GoodsReceipt · @@unique([tenantId,supplierInvoiceId,goodsReceiptId])
- **SupplierReturn** [T]: internalNumber:Str, supplierReturnNumber:Str?, status:SupplierReturnStatus, notes:Str?, confirmedAt:Date?, supplier→Supplier, workOrder→WorkOrder?, vehicle→Vehicle? · @@unique([tenantId,internalNumber])
- **SupplierReturnLine** [T]: quantity:Dec, unitCost:Dec?, supplierReferenceSnapshot:Str?, nameSnapshot:Str, supplierReturn→SupplierReturn, goodsReceiptLine→GoodsReceiptLine?, supplierInvoiceLine→SupplierInvoiceLine?, workOrder→WorkOrder?, vehicle→Vehicle?, material→Material?, inventoryMovement→InventoryMovement?
- **SupplierRectificationInvoice** [T]: internalNumber:Str, supplierRectificationNumber:Str?, type:SupplierRectificationType, invoiceDate:Date, totalNet:Dec?, totalTax:Dec?, totalGross:Dec?, notes:Str?, supplier→Supplier, supplierInvoice→SupplierInvoice, supplierReturn→SupplierReturn? · @@unique([tenantId,internalNumber])
- **SupplierRectificationInvoiceLine** [T]: quantity:Dec, unitCost:Dec?, supplierDiscountPercent:Dec?, supplierTaxPercent:Dec?, totalNet:Dec?, nameSnapshot:Str, supplierRectificationInvoice→SupplierRectificationInvoice, supplierInvoiceLine→SupplierInvoiceLine?, supplierReturnLine→SupplierReturnLine?, material→Material?
- **DocumentSequence** [T]: documentType:DocumentType, year:Int, nextNumber:Int · @@unique([tenantId,documentType,year])
- **ServiceTemplate** [T]: name:Str, description:Str?, isArchived:Bool, archivedAt:Date?
- **InspectionTemplate** [T]: name:Str, description:Str?, isArchived:Bool, archivedAt:Date?
- **InspectionTemplateSection** [T]: title:Str, description:Str?, position:Int, template→InspectionTemplate
- **InspectionTemplateItem** [T]: title:Str, description:Str?, position:Int, section→InspectionTemplateSection
- **WorkOrderInspection** [T]: templateId:Str?, nameSnapshot:Str, descriptionSnapshot:Str?, status:WorkOrderInspectionStatus, completedAt:Date?, note:Str?, internalNote:Str?, workOrder→WorkOrder, completedBy→User? · @@unique([tenantId,workOrderId,templateId])
- **WorkOrderInspectionSection** [T]: titleSnapshot:Str, descriptionSnapshot:Str?, position:Int, inspection→WorkOrderInspection
- **WorkOrderInspectionItem** [T]: titleSnapshot:Str, descriptionSnapshot:Str?, position:Int, rating:InspectionRating?, note:Str?, internalNote:Str?, completedAt:Date?, inspectionSection→WorkOrderInspectionSection, completedBy→User?
- **WorkOrderServiceInspectionLink** [T]: service→WorkOrderService, inspection→WorkOrderInspection · @@unique([tenantId,serviceId,inspectionId])
- **ServiceTemplateLabor** [T]: name:Str, description:Str?, estimatedMinutes:Int?, billedMinutes:Int?, rateSnapshot:Dec?, discountPercent:Dec?, discountAmount:Dec?, template→ServiceTemplate
- **ServiceTemplatePart** [T]: isPlaceholder:Bool, placeholderLabel:Str?, placeholderCategory:Str?, placeholderRequired:Bool, nameSnapshot:Str, referenceSnapshot:Str?, quantity:Dec, unit:Str?, unitPriceSnapshot:Dec?, discountAmount:Dec?, template→ServiceTemplate, inventoryItem→InventoryItem?
- **AssistantDraft** [T]: authorRole:Role, source:AssistantDraftSource, sttProvider:VoiceSttProvider?, usedAi:Bool, transcript:Str, contextWorkOrderId:Str?, workOrderId:Str?, actions:Json, notUnderstood:Str[], notice:Str?, schemaVersion:Int, status:AssistantDraftStatus, revision:Int, applyingAt:Date?, confirmedAt:Date?, approvedByUserId:Str?, approvedAt:Date?, rejectedByUserId:Str?, rejectedAt:Date?, rejectReason:Str?, appliedAt:Date?, expiresAt:Date, author(authorUserId)→User
- **PushSubscription** [T]: endpoint:Str!u, endpointHost:Str, p256dh:Str, auth:Str, deviceLabel:Str?, failureCount:Int, lastSuccessAt:Date?, user→User
- **UserPushPreference** [T]: kind:PushKind, enabled:Bool, user→User · @@unique([userId,kind])
- **WorkOrderStatusAlertPush** [T]: statusChangedAt:Date, notifiedAt:Date, workOrder→WorkOrder · @@unique([workOrderId,statusChangedAt])
- **AuthSession** [T]: tokenHash:Str!u, familyId:Str, rememberMe:Bool, isApp:Bool, userAgent:Str?, tokenVersion:Int, lastUsedAt:Date, expiresAt:Date, absoluteExpiresAt:Date, rotatedAt:Date?, replacedById:Str?, graceUsedAt:Date?, revokedAt:Date?, user→User
- **LoginThrottle** [sin tenantId]: keyHash:Str, failedCount:Int, lockedUntil:Date?, lastFailedAt:Date
- **VehicleFluidProfile** [T]: plate:Str, source:FluidSource, sourceVehicleId:Str, vehicleLabel:Str, data:Json, fetchedAt:Date, createdBy→User? · @@unique([tenantId,plate,source])
- **FluidProductImage** [sin tenantId]: source:FluidSource, productId:Str, status:FluidImageStatus, contentType:Str?, data:Bytes?, width:Int?, height:Int?, byteSize:Int?, etag:Str?, fetchedAt:Date · @@unique([source,productId])

## Enums

- **Role**: SUPERADMIN | ADMIN | RECEPTIONIST | ADMINISTRATION | MECHANIC
- **CustomerType**: INDIVIDUAL | COMPANY
- **FuelType**: GASOLINE | DIESEL | ELECTRIC | HYBRID | LPG | OTHER
- **WorkOrderStatus**: RECEIVED | PENDING_APPROVAL | WAITING_PARTS | PENDING_REPAIR | IN_PROGRESS | DONE | DELIVERED | CANCELLED
- **WorkOrderStatusChangeSource**: MANUAL | BOARD | AUTO
- **WorkOrderPriority**: LOW | NORMAL | HIGH | URGENT
- **WorkOrderCardMode**: STANDARD | CONDENSED
- **WorkflowViewMode**: TODAY | COLUMNS | LIST
- **WorkOrderConsentCaptureMethod**: CANVAS | HARDWARE
- **AgendaMode**: CAPACITY | MECHANICS | BAYS | MIXED
- **BreakPolicy**: MOVE_TO_NEXT_SPAN | SPLIT_ACROSS_BREAK
- **CapacityMode**: SLOTS | DAILY_TOTAL
- **ScheduleResourceType**: CAPACITY | MECHANIC | BAY
- **AppointmentStatus**: SCHEDULED | CONFIRMED | COMPLETED | CANCELLED | NO_SHOW
- **CalendarIntegrationProvider**: ICLOUD
- **CalendarIntegrationStatus**: CONNECTED | ERROR | DISABLED
- **AgendaEventSource**: INTERNAL | ICLOUD
- **AgendaEventType**: WORK | MEDICAL | COURSE | ABSENCE | PERSONAL | CLOSURE | OTHER
- **BayType**: LIFT | PIT | BOX | OTHER
- **WorkSlotStatus**: UNSCHEDULED | PLANNED | IN_PROGRESS | DONE | CANCELLED
- **WorkSlotWaitingReason**: PARTS | APPROVAL | OTHER
- **InspectionRating**: OK | NEED_ATTENTION | URGENT | NOT_INSPECTED | NA
- **WorkOrderInspectionStatus**: IN_PROGRESS | COMPLETED
- **DisplayScreenTheme**: DARK | LIGHT
- **EstimateSource**: MANUAL | HISTORY | TEMPLATE | AI
- **AiProvider**: NONE | GEMINI | OPENAI_COMPATIBLE
- **InventoryMovementReason**: ADJUSTMENT | PURCHASE_RECEIPT | OPENING_BALANCE_IN | PURCHASE_IN | SUPPLIER_RETURN_OUT | WORKORDER_RESERVE | WORKORDER_CONSUME | WORKORDER_RELEASE | WORKORDER_REVERT
- **InventoryItemType**: STANDARD | TIRE
- **TireSeason**: SUMMER | WINTER | ALL_SEASON
- **PurchaseOrderStatus**: DRAFT | CONFIRMED | PARTIALLY_RECEIVED | RECEIVED | CANCELLED
- **PurchaseRequestStatus**: DRAFT | REQUESTED | PARTIALLY_ORDERED | ORDERED | PARTIALLY_RECEIVED | RECEIVED | CANCELLED
- **SupplierInvoiceReconciliationStatus**: PENDING | MATCHED | MISMATCH
- **SupplierReturnStatus**: DRAFT | CONFIRMED | CANCELLED
- **SupplierRectificationType**: TOTAL | PARTIAL
- **DocumentType**: WORK_ORDER | PURCHASE_REQUEST | PURCHASE_ORDER | GOODS_RECEIPT | SUPPLIER_INVOICE | SUPPLIER_RETURN | SUPPLIER_RECTIFICATION_INVOICE | INVOICE
- **WorkOrderServiceStatus**: DRAFT | IN_PROGRESS | DONE | CANCELLED
- **WorkOrderServiceLaborStatus**: PENDING | IN_PROGRESS | DONE | CANCELLED
- **WorkOrderPartStockEffect**: NONE | CONSUME
- **StagingKitStatus**: PENDING | PARTIAL | READY
- **VoiceSttProvider**: BROWSER | GROQ_WHISPER | GEMINI | OPENAI
- **AssistantDraftStatus**: OPEN | PENDING_APPROVAL | APPLIED | REJECTED | DISCARDED
- **AssistantDraftSource**: VOICE_CLOUD | VOICE_BROWSER | TEXT
- **PushKind**: ASSISTANT_APPROVAL_PENDING | ASSISTANT_RESULT | MECHANIC_ASSIGNMENT | STATUS_TIME_ALERT
- **FluidSource**: CASTROL | TOTALENERGIES | IADA | MOTUL | SHELL | ENI
- **FluidImageStatus**: OK | MISSING
