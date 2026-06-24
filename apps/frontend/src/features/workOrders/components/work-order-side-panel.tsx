import { useEffect, useMemo, useRef, useState } from 'react'
import { ServiceTimeEntriesSection } from '@/features/timeEntries/components/service-time-entries-section'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Car, ChevronLeft, ChevronsUpDown, ClipboardPen, FileText, Hammer, Package, Trash2, User, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  getInventoryRequest,
  getSuggestedSalePriceRequest,
  getSupplierProductsRequest,
} from '@/features/inventory/api/inventory-api'
import type { InventoryItem } from '@/features/inventory/model/types'
import {
  createWorkOrderPartRequest,
  deleteWorkOrderPartRequest,
  updateWorkOrderPartRequest,
} from '@/features/workOrderParts/api/work-order-parts-api'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { getAssignableUsersRequest } from '@/features/users/api/users-api'
import {
  createWorkOrderLaborRequest,
  createWorkOrderServiceRequest,
  deleteWorkOrderLaborRequest,
  deleteWorkOrderServiceRequest,
  getWorkOrderLaborsRequest,
  getWorkOrderServiceLaborsRequest,
  updateWorkOrderLaborRequest,
  updateWorkOrderServiceRequest,
} from '@/features/workOrderServices/api/work-order-services-api'
import type { WorkOrderService, WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import type { WorkOrderPanelSelection, MobilePanelDetent } from '@/features/workOrders/model/work-order-detail-ui'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { formatCurrency, formatDate } from '@/shared/lib/format'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'

function parseTagsInput(value: string) {
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .filter((tag, index, list) => list.indexOf(tag) === index)
}

function PanelField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{value || '-'}</span>
    </div>
  )
}

function formatConsentSignedAt(value?: string | null) {
  if (!value) return null
  return new Date(value).toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

function WorkOrderConsentPanelBlock({ order }: { order: WorkOrderDetail }) {
  const consent = order.consent

  if (!consent) {
    return (
      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
        <span className="text-xs font-semibold uppercase tracking-wide text-amber-800">Consentimiento</span>
        <p className="text-sm font-medium text-amber-900">Pendiente de firma</p>
        <p className="text-xs text-amber-800/80">
          La captura de firma está disponible en la cabecera de la OT mientras siga pendiente.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Consentimiento</span>
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
          Firmado
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <PanelField label="Firmante" value={consent.signerName ?? 'No indicado'} />
        <PanelField label="Fecha firma" value={formatConsentSignedAt(consent.signedAt) ?? '-'} />
      </div>
      <PanelField label="Método" value={consent.captureMethod === 'HARDWARE' ? 'Dispositivo externo' : 'Pantalla / ratón'} />

      <div className="space-y-1">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Firma</span>
        <div className="rounded-lg border bg-white p-3">
          <img
            src={consent.signatureImageDataUrl}
            alt="Firma del cliente"
            className="max-h-40 w-full object-contain"
          />
        </div>
      </div>

      {consent.consentTextSnapshot ? (
        <div className="space-y-1">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Texto aceptado</span>
          <p className="rounded-lg border bg-white/80 p-3 text-xs leading-relaxed text-muted-foreground">
            {consent.consentTextSnapshot}
          </p>
        </div>
      ) : null}
    </div>
  )
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  baseSelection?: { mode: 'work-order' }
  overlaySelection: WorkOrderPanelSelection | null
  onCloseOverlay: () => void
  workOrderId: string
  order: WorkOrderDetail
  services: WorkOrderService[]
  parts: WorkOrderPart[]
  desktopWidth?: number
  desktopMinWidth?: number
  desktopMaxWidth?: number
  onDesktopWidthChange?: (width: number) => void
  showDesktopResizeHandle?: boolean
  onOpenOverlay?: (selection: WorkOrderPanelSelection) => void
}

export function WorkOrderSidePanel(props: Props) {
  const { confirm } = useAppAlert()
  const {
    open,
    onOpenChange,
    baseSelection = { mode: 'work-order' },
    overlaySelection,
    onCloseOverlay,
    workOrderId,
    order,
    services,
    parts,
    desktopWidth = 380,
    desktopMinWidth = 320,
    desktopMaxWidth = 520,
    onDesktopWidthChange,
    showDesktopResizeHandle = false,
  } = props
  const isMobile = useIsMobile()
  const [mobileDetent, setMobileDetent] = useState<MobilePanelDetent>('peek')
  const resizeCleanupRef = useRef<(() => void) | null>(null)
  const selection = overlaySelection ?? baseSelection

  useEffect(() => {
    if (!open) setMobileDetent('peek')
  }, [open])

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.()
    }
  }, [])

  const selectedService =
    selection.mode === 'service' && selection.serviceId
      ? services.find((service) => service.id === selection.serviceId) ?? null
      : null

  const selectedPart =
    selection.mode === 'part' && selection.partId
      ? parts.find((part) => part.id === selection.partId) ?? null
      : null

  const laborServiceId =
    selection.mode === 'labor'
      ? selection.serviceId ?? null
      : selection.mode === 'part'
        ? selection.presetServiceId ?? selectedPart?.serviceId ?? null
        : null

  const workOrderLaborsQuery = useQuery({
    queryKey: queryKeys.workOrderLabors(workOrderId),
    queryFn: () => getWorkOrderLaborsRequest(workOrderId),
    enabled: open && (selection.mode === 'labor' || selection.mode === 'part'),
  })

  const serviceLaborsQuery = useQuery({
    queryKey:
      laborServiceId && selection.mode === 'part'
        ? queryKeys.workOrderServiceLabors(workOrderId, laborServiceId)
        : ['panel-service-labors-disabled'],
    queryFn: () => getWorkOrderServiceLaborsRequest(workOrderId, laborServiceId!),
    enabled: Boolean(laborServiceId) && selection.mode === 'part',
  })

  const selectedLabor =
    selection.mode === 'labor' && selection.laborId
      ? (workOrderLaborsQuery.data ?? []).find((labor) => labor.id === selection.laborId) ?? null
      : null

  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventory,
    queryFn: getInventoryRequest,
    enabled: open && (selection.mode === 'part'),
  })
  const assignableUsersQuery = useQuery({
    queryKey: queryKeys.usersAssignable,
    queryFn: getAssignableUsersRequest,
    enabled: open && selection.mode === 'labor',
  })

  const [serviceForm, setServiceForm] = useState({
    name: '',
    description: '',
    note: '',
    status: 'DRAFT' as WorkOrderService['status'],
    tagsText: '',
    position: '0',
    estimatedMinutes: '',
  })
  const [laborForm, setLaborForm] = useState({
    serviceId: '',
    name: '',
    description: '',
    status: 'PENDING' as WorkOrderServiceLabor['status'],
    mechanicId: '',
    estimatedMinutes: '',
    billedMinutes: '',
    rateSnapshot: '',
    discountAmount: '',
    tagsText: '',
  })
  const [partForm, setPartForm] = useState({
    serviceId: '',
    laborId: '',
    inventoryItemId: '',
    supplierIdSnapshot: '',
    nameSnapshot: '',
    referenceSnapshot: '',
    quantity: '1',
    unitPriceSnapshot: '',
    costSnapshot: '',
    supplierDiscountSnapshotPercent: '',
    saleDiscountPercent: '',
    discountAmount: '0',
    tagsText: '',
  })

  useEffect(() => {
    if (selection.mode !== 'service') return
    setServiceForm({
      name: selectedService?.name ?? '',
      description: selectedService?.description ?? '',
      note: selectedService?.note ?? '',
      status: (selectedService?.status ?? 'DRAFT') as WorkOrderService['status'],
      tagsText: (selectedService?.tags ?? []).join(', '),
      position: String(selectedService?.position ?? services.length),
      estimatedMinutes: String(selectedService?.estimatedMinutes ?? 0),
    })
  }, [selection, selectedService, services.length])

  useEffect(() => {
    if (selection.mode !== 'labor') return
    setLaborForm({
      serviceId: selectedLabor?.serviceId ?? selection.serviceId ?? '',
      name: selectedLabor?.name ?? '',
      description: selectedLabor?.description ?? '',
      status: (selectedLabor?.status ?? 'PENDING') as WorkOrderServiceLabor['status'],
      mechanicId: selectedLabor?.mechanicId ?? '',
      estimatedMinutes:
        selectedLabor?.estimatedMinutes !== null && selectedLabor?.estimatedMinutes !== undefined
          ? String(selectedLabor.estimatedMinutes)
          : '',
      billedMinutes:
        selectedLabor?.billedMinutes !== null && selectedLabor?.billedMinutes !== undefined
          ? String(selectedLabor.billedMinutes)
          : '',
      rateSnapshot: selectedLabor?.rateSnapshot != null ? String(selectedLabor.rateSnapshot) : '',
      discountAmount: selectedLabor?.discountAmount != null ? String(selectedLabor.discountAmount) : '',
      tagsText: (selectedLabor?.tags ?? []).join(', '),
    })
  }, [selection, selectedLabor])

  useEffect(() => {
    if (selection.mode !== 'part') return
    setPartForm({
      serviceId:
        selectedPart?.serviceId ?? selection.presetServiceId ?? '',
      laborId:
        selectedPart?.laborId ?? selection.presetLaborId ?? '',
      inventoryItemId: selectedPart?.inventoryItemId ?? '',
      supplierIdSnapshot: selectedPart?.supplierIdSnapshot ?? '',
      nameSnapshot: selectedPart?.nameSnapshot ?? '',
      referenceSnapshot: selectedPart?.referenceSnapshot ?? '',
      quantity: selectedPart ? String(selectedPart.quantity) : '1',
      unitPriceSnapshot:
        selectedPart?.saleUnitPriceSnapshot != null
          ? String(selectedPart.saleUnitPriceSnapshot)
          : selectedPart?.unitPriceSnapshot != null
            ? String(selectedPart.unitPriceSnapshot)
            : '',
      costSnapshot: selectedPart?.costSnapshot != null ? String(selectedPart.costSnapshot) : '',
      supplierDiscountSnapshotPercent:
        selectedPart?.supplierDiscountSnapshotPercent != null
          ? String(selectedPart.supplierDiscountSnapshotPercent)
          : '',
      saleDiscountPercent:
        selectedPart?.saleDiscountPercent != null ? String(selectedPart.saleDiscountPercent) : '',
      discountAmount:
        selectedPart?.saleDiscountAmount != null
          ? String(selectedPart.saleDiscountAmount)
          : selectedPart?.discountAmount != null
            ? String(selectedPart.discountAmount)
            : '0',
      tagsText: (selectedPart?.tags ?? []).join(', '),
    })
  }, [selection, selectedPart])

  const selectedInventoryForPart =
    selection.mode === 'part' && partForm.inventoryItemId
      ? (inventoryQuery.data ?? []).find((item) => item.id === partForm.inventoryItemId) ?? null
      : null

  const partMaterialId =
    selectedPart?.materialId ??
    selectedPart?.material?.id ??
    selectedInventoryForPart?.materialId ??
    ''

  const supplierProductsQuery = useQuery({
    queryKey: partMaterialId
      ? queryKeys.inventoryItemSupplierLinks(partMaterialId)
      : ['inventory-item-suppliers-disabled'],
    queryFn: () => getSupplierProductsRequest(partMaterialId),
    enabled: open && selection.mode === 'part' && Boolean(partMaterialId),
  })

  const suggestedSalePriceQuery = useQuery({
    queryKey: partMaterialId
      ? queryKeys.inventorySuggestedSalePrice(partMaterialId, partForm.supplierIdSnapshot || undefined)
      : ['inventory-suggested-sale-price-disabled'],
    queryFn: () => getSuggestedSalePriceRequest(partMaterialId, partForm.supplierIdSnapshot || undefined),
    enabled: open && selection.mode === 'part' && Boolean(partMaterialId),
  })

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open && selection.mode === 'part',
  })

  const invalidateOrderQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderLabors(workOrderId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
    ])
    if (laborServiceId) {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderServiceLabors(workOrderId, laborServiceId),
      })
    }
  }

  const serviceSaveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: serviceForm.name,
        description: serviceForm.description || undefined,
        note: serviceForm.note || undefined,
        status: serviceForm.status,
        tags: parseTagsInput(serviceForm.tagsText),
        position: Number(serviceForm.position || 0),
        estimatedMinutes: Number(serviceForm.estimatedMinutes || 0),
      }
      if (selectedService) {
        return updateWorkOrderServiceRequest(workOrderId, selectedService.id, payload)
      }
      return createWorkOrderServiceRequest(workOrderId, payload)
    },
    onMutate: async () => {
      if (!selectedService) return undefined
      const key = queryKeys.workOrderServices(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderService[]>(key)
      queryClient.setQueryData<WorkOrderService[]>(key, (current = []) =>
        current.map((item) =>
          item.id === selectedService.id
            ? {
                ...item,
                name: serviceForm.name,
                description: serviceForm.description || null,
                note: serviceForm.note || null,
                status: serviceForm.status,
                tags: parseTagsInput(serviceForm.tagsText),
                position: Number(serviceForm.position || 0),
                estimatedMinutes: Number(serviceForm.estimatedMinutes || 0),
              }
            : item,
        ),
      )
      return { key, previous }
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
    onSuccess: async () => {
      await invalidateOrderQueries()
    },
  })

  const serviceDeleteMutation = useMutation({
    mutationFn: async () => {
      if (!selectedService) throw new Error('No service selected')
      return deleteWorkOrderServiceRequest(workOrderId, selectedService.id)
    },
    onSuccess: async () => {
      await invalidateOrderQueries()
      onCloseOverlay()
    },
  })

  const laborSaveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        serviceId: laborForm.serviceId || null,
        name: laborForm.name,
        description: laborForm.description || undefined,
        status: laborForm.status,
        mechanicId: laborForm.mechanicId || null,
        billedMinutes: laborForm.billedMinutes ? Number(laborForm.billedMinutes) : null,
        rateSnapshot: laborForm.rateSnapshot || null,
        discountAmount: laborForm.discountAmount || null,
        tags: parseTagsInput(laborForm.tagsText),
      }
      if (selectedLabor) {
        return updateWorkOrderLaborRequest(workOrderId, selectedLabor.id, payload)
      }
      return createWorkOrderLaborRequest(workOrderId, payload)
    },
    onMutate: async () => {
      if (!selectedLabor || selection.mode !== 'labor') return undefined
      const key = queryKeys.workOrderLabors(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderServiceLabor[]>(key)
      queryClient.setQueryData<WorkOrderServiceLabor[]>(key, (current = []) =>
        current.map((item) =>
          item.id === selectedLabor.id
            ? {
                ...item,
                serviceId: laborForm.serviceId || null,
                service: services.find((service) => service.id === laborForm.serviceId) ?? null,
                name: laborForm.name,
                description: laborForm.description || null,
                status: laborForm.status,
                mechanicId: laborForm.mechanicId || null,
                billedMinutes: laborForm.billedMinutes ? Number(laborForm.billedMinutes) : null,
                rateSnapshot: laborForm.rateSnapshot || null,
                discountAmount: laborForm.discountAmount || null,
                tags: parseTagsInput(laborForm.tagsText),
              }
            : item,
        ),
      )
      return { key, previous }
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
    onSuccess: async () => {
      await invalidateOrderQueries()
    },
  })

  const laborDeleteMutation = useMutation({
    mutationFn: async () => {
      if (!selectedLabor || selection.mode !== 'labor') throw new Error('No labor selected')
      return deleteWorkOrderLaborRequest(workOrderId, selectedLabor.id)
    },
    onSuccess: async () => {
      await invalidateOrderQueries()
      onCloseOverlay()
    },
  })

  const partSaveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        serviceId: partForm.serviceId || null,
        laborId: partForm.laborId || null,
        nameSnapshot: partForm.nameSnapshot || undefined,
        referenceSnapshot: partForm.referenceSnapshot || null,
        quantity: partForm.quantity,
        unitPriceSnapshot: partForm.unitPriceSnapshot || null,
        discountAmount: partForm.discountAmount || null,
        supplierIdSnapshot: partForm.supplierIdSnapshot || null,
        costSnapshot: partForm.costSnapshot || null,
        supplierDiscountSnapshotPercent: partForm.supplierDiscountSnapshotPercent || null,
        saleUnitPriceSnapshot: partForm.unitPriceSnapshot || null,
        saleDiscountPercent: partForm.saleDiscountPercent || null,
        saleDiscountAmount: partForm.discountAmount || null,
        tags: parseTagsInput(partForm.tagsText),
      }

      if (selectedPart) {
        return updateWorkOrderPartRequest(workOrderId, selectedPart.id, payload)
      }

      return createWorkOrderPartRequest(workOrderId, {
        ...payload,
        inventoryItemId: partForm.inventoryItemId || null,
        nameSnapshot: partForm.inventoryItemId ? undefined : partForm.nameSnapshot,
        referenceSnapshot: partForm.inventoryItemId ? undefined : partForm.referenceSnapshot || null,
      })
    },
    onMutate: async () => {
      if (!selectedPart) return undefined
      const key = queryKeys.workOrderParts(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderPart[]>(key)
      queryClient.setQueryData<WorkOrderPart[]>(key, (current = []) =>
        current.map((item) =>
          item.id === selectedPart.id
            ? {
                ...item,
                serviceId: partForm.serviceId || null,
                laborId: partForm.laborId || null,
                nameSnapshot: partForm.nameSnapshot || item.nameSnapshot,
                referenceSnapshot: partForm.referenceSnapshot || null,
                quantity: partForm.quantity,
                unitPriceSnapshot: partForm.unitPriceSnapshot || null,
                discountAmount: partForm.discountAmount || null,
                supplierIdSnapshot: partForm.supplierIdSnapshot || null,
                costSnapshot: partForm.costSnapshot || null,
                supplierDiscountSnapshotPercent: partForm.supplierDiscountSnapshotPercent || null,
                saleUnitPriceSnapshot: partForm.unitPriceSnapshot || null,
                saleDiscountPercent: partForm.saleDiscountPercent || null,
                saleDiscountAmount: partForm.discountAmount || null,
                tags: parseTagsInput(partForm.tagsText),
              }
            : item,
        ),
      )
      return { key, previous }
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
    onSuccess: async () => {
      await invalidateOrderQueries()
    },
  })

  const partDeleteMutation = useMutation({
    mutationFn: async () => {
      if (!selectedPart) throw new Error('No part selected')
      return deleteWorkOrderPartRequest(workOrderId, selectedPart.id)
    },
    onSuccess: async () => {
      await invalidateOrderQueries()
      onCloseOverlay()
    },
  })

  const panelTitle = useMemo(() => {
    switch (selection.mode) {
      case 'work-order':
        return 'Orden de trabajo'
      case 'customer':
        return 'Cliente'
      case 'vehicle':
        return 'Vehículo'
      case 'service':
        return selectedService ? `Servicio · ${selectedService.name}` : 'Nuevo servicio'
      case 'labor':
        return selectedLabor ? `Labor · ${selectedLabor.name}` : 'Nueva labor'
      case 'part':
        return selectedPart ? `Material · ${selectedPart.nameSnapshot}` : 'Nuevo material'
      default:
        return 'Detalle'
    }
  }, [selection.mode, selectedService, selectedLabor, selectedPart])

  const panelIcon = useMemo(() => {
    switch (selection.mode) {
      case 'work-order': return <FileText className="h-4 w-4 text-muted-foreground" />
      case 'customer': return <User className="h-4 w-4 text-muted-foreground" />
      case 'vehicle': return <Car className="h-4 w-4 text-muted-foreground" />
      case 'service': return <Wrench className="h-4 w-4 text-muted-foreground" />
      case 'labor': return <Hammer className="h-4 w-4 text-muted-foreground" />
      case 'part': return <Package className="h-4 w-4 text-muted-foreground" />
      default: return null
    }
  }, [selection.mode])

  const selectedServiceLabors = workOrderLaborsQuery.data ?? serviceLaborsQuery.data ?? []
  const canAutosaveService = Boolean(selectedService)
  const canAutosaveLabor = Boolean(selectedLabor)
  const canAutosavePart = Boolean(selectedPart)

  const triggerServiceAutosave = () => {
    if (!canAutosaveService || serviceSaveMutation.isPending) return
    serviceSaveMutation.mutate()
  }
  const triggerLaborAutosave = () => {
    if (!canAutosaveLabor || laborSaveMutation.isPending) return
    laborSaveMutation.mutate()
  }
  const triggerPartAutosave = () => {
    if (!canAutosavePart || partSaveMutation.isPending) return
    partSaveMutation.mutate()
  }

  const panelBody = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b bg-muted/10 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {panelIcon}
          <h3 className="truncate text-lg font-semibold text-foreground">{panelTitle}</h3>
        </div>
        <div className="flex items-center gap-2">
          {isMobile && selection.mode !== 'work-order' ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMobileDetent((prev) => (prev === 'peek' ? 'expanded' : 'peek'))}
            >
              <ChevronsUpDown className="h-4 w-4" />
              {mobileDetent === 'peek' ? 'Expandir' : 'Minimizar'}
            </Button>
          ) : null}
          {!isMobile && overlaySelection ? (
            <Button size="sm" variant="ghost" onClick={onCloseOverlay} className="gap-1.5">
              <ChevronLeft className="h-4 w-4" />
              Atrás
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {selection.mode === 'work-order' ? (
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border bg-white p-4">
              <div className="flex items-center gap-2 pb-1">
                <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Orden</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <PanelField label="OT" value={order.internalNumber} />
                <PanelField label="Creada" value={formatDate(order.createdAt)} />
              </div>
              <PanelField label="Estado" value={order.status} />
              {order.priority ? <PanelField label="Prioridad" value={order.priority} /> : null}
              <PanelField
                label="Consentimiento"
                value={
                  order.consent
                    ? `Firmado${formatConsentSignedAt(order.consent.signedAt) ? ` · ${formatConsentSignedAt(order.consent.signedAt)}` : ''}`
                    : 'Pendiente'
                }
              />
            </div>

            <WorkOrderConsentPanelBlock order={order} />

            <div className="space-y-3 rounded-xl border bg-white p-4">
              <div className="flex items-center gap-2 pb-1">
                <User className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cliente y vehículo</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Cliente</span>
                {order.customer ? (
                  <div className="rounded-lg border bg-muted/10 px-3 py-2 text-sm font-medium text-foreground">
                    {order.customer.name}
                  </div>
                ) : (
                  <span className="text-sm font-medium text-foreground">Sin asignar</span>
                )}
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Vehículo</span>
                {order.vehicle ? (
                  <div className="rounded-lg border bg-muted/10 px-3 py-2 text-sm font-medium text-foreground">
                    {order.vehicle.plate}{' '}
                    {order.vehicle.brand || order.vehicle.model
                      ? `· ${[order.vehicle.brand, order.vehicle.model].filter(Boolean).join(' ')}`
                      : ''}
                  </div>
                ) : (
                  <span className="text-sm font-medium text-foreground">Sin asignar</span>
                )}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border bg-white p-4">
              <div className="flex items-center gap-2 pb-1">
                <ClipboardPen className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Datos</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <PanelField label="Kilómetros" value={order.km != null ? String(order.km) : '-'} />
                <PanelField label="Combustible" value={order.fuelLevel != null ? `${order.fuelLevel}%` : '-'} />
              </div>
            </div>

            {order.notes ? (
              <div className="space-y-2 rounded-xl border bg-white p-4">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Notas</span>
                <div className="rounded-lg border bg-muted/10 p-3 text-sm text-foreground">{order.notes}</div>
              </div>
            ) : null}
          </div>
        ) : null}

        {selection.mode === 'customer' ? (
          <div className="space-y-3 rounded-xl border bg-white p-4">
            <div className="flex items-center gap-2 pb-1">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cliente</span>
            </div>
            <PanelField label="Nombre" value={order.customer?.name ?? '-'} />
            <PanelField label="Teléfono" value={order.customer?.phone ?? '-'} />
            <PanelField label="Email" value={order.customer?.email ?? '-'} />
          </div>
        ) : null}

        {selection.mode === 'vehicle' ? (
          <div className="space-y-3 rounded-xl border bg-white p-4">
            <div className="flex items-center gap-2 pb-1">
              <Car className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Vehículo</span>
            </div>
            <PanelField label="Matrícula" value={order.vehicle?.plate ?? '-'} />
            <PanelField
              label="Marca/Modelo"
              value={[order.vehicle?.brand, order.vehicle?.model].filter(Boolean).join(' ') || '-'}
            />
            <PanelField label="VIN" value={order.vehicle?.vin ?? '-'} />
          </div>
        ) : null}

        {selection.mode === 'service' ? (
          <form
            className="space-y-4 rounded-xl border bg-white p-4"
            onSubmit={(event) => {
              event.preventDefault()
              serviceSaveMutation.mutate()
            }}
          >
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Nombre</label>
              <input
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={serviceForm.name}
                onChange={(event) => setServiceForm((prev) => ({ ...prev, name: event.target.value }))}
                onBlur={triggerServiceAutosave}
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Descripción</label>
              <textarea
                className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={serviceForm.description}
                onChange={(event) => setServiceForm((prev) => ({ ...prev, description: event.target.value }))}
                onBlur={triggerServiceAutosave}
              />
            </div>
            <hr className="border-border" />
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Estado</label>
                <select
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={serviceForm.status}
                  onChange={(event) => {
                    setServiceForm((prev) => ({ ...prev, status: event.target.value as WorkOrderService['status'] }))
                    if (canAutosaveService) {
                      setTimeout(triggerServiceAutosave, 0)
                    }
                  }}
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="DONE">DONE</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Posición</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  type="number"
                  min={0}
                  value={serviceForm.position}
                  onChange={(event) => setServiceForm((prev) => ({ ...prev, position: event.target.value }))}
                  onBlur={triggerServiceAutosave}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Min. estimados</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  type="number"
                  min={0}
                  value={serviceForm.estimatedMinutes}
                  onChange={(event) => setServiceForm((prev) => ({ ...prev, estimatedMinutes: event.target.value }))}
                  onBlur={triggerServiceAutosave}
                />
              </div>
            </div>
            <hr className="border-border" />
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Nota</label>
              <textarea
                className="min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={serviceForm.note}
                onChange={(event) => setServiceForm((prev) => ({ ...prev, note: event.target.value }))}
                onBlur={triggerServiceAutosave}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tags (coma separada)</label>
              <input
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={serviceForm.tagsText}
                onChange={(event) => setServiceForm((prev) => ({ ...prev, tagsText: event.target.value }))}
                onBlur={triggerServiceAutosave}
              />
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                {selectedService ? (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={serviceDeleteMutation.isPending}
                    onClick={async () => {
                      const shouldDelete = await confirm({
                        tone: 'danger',
                        title: 'Eliminar servicio',
                        description: `¿Eliminar servicio "${selectedService.name}"?`,
                        confirmAction: { label: 'Eliminar', variant: 'destructive' },
                      })
                      if (!shouldDelete) return
                      serviceDeleteMutation.mutate()
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </Button>
                ) : null}
              </div>
              {!selectedService ? (
                <Button type="submit" disabled={serviceSaveMutation.isPending}>
                  {serviceSaveMutation.isPending ? 'Guardando...' : 'Crear servicio'}
                </Button>
              ) : null}
            </div>
            {serviceSaveMutation.error ? <p className="text-sm text-destructive">{serviceSaveMutation.error.message}</p> : null}
            {serviceDeleteMutation.error ? <p className="text-sm text-destructive">{serviceDeleteMutation.error.message}</p> : null}
          </form>
        ) : null}

        {selection.mode === 'service' && selection.serviceId ? (
          <ServiceTimeEntriesSection workOrderServiceId={selection.serviceId} />
        ) : null}

        {selection.mode === 'labor' ? (
          <form
            className="space-y-4 rounded-xl border bg-white p-4"
            onSubmit={(event) => {
              event.preventDefault()
              laborSaveMutation.mutate()
            }}
          >
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Servicio</label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={laborForm.serviceId}
                onChange={(event) => {
                  setLaborForm((prev) => ({ ...prev, serviceId: event.target.value }))
                  if (canAutosaveLabor) {
                    setTimeout(triggerLaborAutosave, 0)
                  }
                }}
              >
                <option value="">Extra OT</option>
                {services.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Nombre</label>
              <input
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={laborForm.name}
                onChange={(event) => setLaborForm((prev) => ({ ...prev, name: event.target.value }))}
                onBlur={triggerLaborAutosave}
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Descripción</label>
              <textarea
                className="min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={laborForm.description}
                onChange={(event) => setLaborForm((prev) => ({ ...prev, description: event.target.value }))}
                onBlur={triggerLaborAutosave}
              />
            </div>
            <hr className="border-border" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Estado</label>
                <select
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={laborForm.status}
                  onChange={(event) => {
                    setLaborForm((prev) => ({ ...prev, status: event.target.value as WorkOrderServiceLabor['status'] }))
                    if (canAutosaveLabor) {
                      setTimeout(triggerLaborAutosave, 0)
                    }
                  }}
                >
                  <option value="PENDING">PENDING</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="DONE">DONE</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Técnico (opcional)</label>
                <select
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={laborForm.mechanicId}
                  onChange={(event) => {
                    setLaborForm((prev) => ({ ...prev, mechanicId: event.target.value }))
                    if (canAutosaveLabor) {
                      setTimeout(triggerLaborAutosave, 0)
                    }
                  }}
                >
                  <option value="">Sin asignar</option>
                  {(assignableUsersQuery.data ?? []).map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.email} ({user.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <hr className="border-border" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Min. facturables</label>
                <input
                  type="number"
                  min={0}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={laborForm.billedMinutes}
                  onChange={(event) => setLaborForm((prev) => ({ ...prev, billedMinutes: event.target.value }))}
                  onBlur={triggerLaborAutosave}
                />
              </div>
            </div>
            <hr className="border-border" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tarifa</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={laborForm.rateSnapshot}
                  onChange={(event) => setLaborForm((prev) => ({ ...prev, rateSnapshot: event.target.value }))}
                  onBlur={triggerLaborAutosave}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Descuento</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={laborForm.discountAmount}
                  onChange={(event) => setLaborForm((prev) => ({ ...prev, discountAmount: event.target.value }))}
                  onBlur={triggerLaborAutosave}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tags</label>
              <input
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={laborForm.tagsText}
                onChange={(event) => setLaborForm((prev) => ({ ...prev, tagsText: event.target.value }))}
                onBlur={triggerLaborAutosave}
              />
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                {selectedLabor ? (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={laborDeleteMutation.isPending}
                    onClick={async () => {
                      const shouldDelete = await confirm({
                        tone: 'danger',
                        title: 'Eliminar labor',
                        description: `¿Eliminar labor "${selectedLabor.name}"?`,
                        confirmAction: { label: 'Eliminar', variant: 'destructive' },
                      })
                      if (!shouldDelete) return
                      laborDeleteMutation.mutate()
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </Button>
                ) : null}
              </div>
              {!selectedLabor ? (
                <Button type="submit" disabled={laborSaveMutation.isPending}>
                  {laborSaveMutation.isPending ? 'Guardando...' : 'Crear labor'}
                </Button>
              ) : null}
            </div>
            {laborSaveMutation.error ? <p className="text-sm text-destructive">{laborSaveMutation.error.message}</p> : null}
            {laborDeleteMutation.error ? <p className="text-sm text-destructive">{laborDeleteMutation.error.message}</p> : null}
          </form>
        ) : null}

        {selection.mode === 'part' ? (
          <form
            className="space-y-4 rounded-xl border bg-white p-4"
            onSubmit={(event) => {
              event.preventDefault()
              partSaveMutation.mutate()
            }}
          >
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Servicio</label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={partForm.serviceId}
                onChange={(event) => {
                  setPartForm((prev) => ({ ...prev, serviceId: event.target.value, laborId: '' }))
                  if (canAutosavePart) {
                    setTimeout(triggerPartAutosave, 0)
                  }
                }}
              >
                <option value="">Adicional OT</option>
                {services.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Labor (opcional)</label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={partForm.laborId}
                onChange={(event) => {
                  setPartForm((prev) => ({ ...prev, laborId: event.target.value }))
                  if (canAutosavePart) {
                    setTimeout(triggerPartAutosave, 0)
                  }
                }}
              >
                <option value="">Sin labor</option>
                {selectedServiceLabors
                  .filter((labor) =>
                    partForm.serviceId ? labor.serviceId === partForm.serviceId : labor.serviceId === null,
                  )
                  .map((labor) => (
                    <option key={labor.id} value={labor.id}>
                      {labor.name}
                    </option>
                  ))}
              </select>
            </div>

            {!selectedPart ? (
              <>
                <div className="space-y-1">
                  <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Ítem inventario (opcional)</label>
                  <select
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    value={partForm.inventoryItemId}
                    onChange={(event) => {
                      const inventoryItemId = event.target.value
                      const selectedInv = (inventoryQuery.data ?? []).find((item) => item.id === inventoryItemId)
                      setPartForm((prev) => ({
                        ...prev,
                        inventoryItemId,
                        supplierIdSnapshot: '',
                        costSnapshot: '',
                        supplierDiscountSnapshotPercent: '',
                        nameSnapshot: inventoryItemId ? selectedInv?.material.name ?? prev.nameSnapshot : prev.nameSnapshot,
                        referenceSnapshot: inventoryItemId ? selectedInv?.material.sku ?? prev.referenceSnapshot : prev.referenceSnapshot,
                        unitPriceSnapshot: inventoryItemId
                          ? prev.unitPriceSnapshot
                          : prev.unitPriceSnapshot,
                      }))
                    }}
                  >
                    <option value="">Pieza no inventariada</option>
                    {(inventoryQuery.data ?? []).map((item: InventoryItem) => (
                      <option key={item.id} value={item.id}>
                        {item.material.sku} · {item.material.name}
                      </option>
                    ))}
                  </select>
                </div>

                {!partForm.inventoryItemId ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Nombre</label>
                      <input
                        className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                        value={partForm.nameSnapshot}
                        onChange={(event) => setPartForm((prev) => ({ ...prev, nameSnapshot: event.target.value }))}
                        onBlur={triggerPartAutosave}
                        required={!partForm.inventoryItemId}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Referencia</label>
                      <input
                        className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                        value={partForm.referenceSnapshot}
                        onChange={(event) => setPartForm((prev) => ({ ...prev, referenceSnapshot: event.target.value }))}
                        onBlur={triggerPartAutosave}
                      />
                    </div>
                  </>
                ) : null}
              </>
            ) : (
              <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                <p className="font-medium">{selectedPart.nameSnapshot}</p>
                <p className="text-muted-foreground">{selectedPart.referenceSnapshot ?? 'Sin referencia'}</p>
                {selectedPart.inventoryItemId ? (
                  <p className="mt-1 text-xs text-primary">Pieza inventariada (inventoryItemId: {selectedPart.inventoryItemId})</p>
                ) : null}
              </div>
            )}

            <hr className="border-border" />
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Proveedor</label>
                <select
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={partForm.supplierIdSnapshot}
                  onChange={(event) => {
                    const supplierIdSnapshot = event.target.value
                    const selectedSupplier = (supplierProductsQuery.data ?? []).find(
                      (item) => item.supplierId === supplierIdSnapshot,
                    )
                    setPartForm((prev) => ({
                      ...prev,
                      supplierIdSnapshot,
                      costSnapshot: supplierIdSnapshot
                        ? selectedSupplier?.lastCost != null
                          ? String(selectedSupplier.lastCost)
                          : prev.costSnapshot
                        : '',
                      supplierDiscountSnapshotPercent: supplierIdSnapshot
                        ? selectedSupplier?.lastDiscountPercent != null
                          ? String(selectedSupplier.lastDiscountPercent)
                          : prev.supplierDiscountSnapshotPercent
                        : '',
                    }))
                  }}
                >
                  <option value="">Sin proveedor</option>
                  {(supplierProductsQuery.data ?? []).map((item) => (
                    <option key={item.id} value={item.supplierId}>
                      {item.supplier?.name ?? item.supplierId}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Coste snapshot</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={partForm.costSnapshot}
                  onChange={(event) => setPartForm((prev) => ({ ...prev, costSnapshot: event.target.value }))}
                  onBlur={triggerPartAutosave}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Dto. proveedor %</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={partForm.supplierDiscountSnapshotPercent}
                  onChange={(event) =>
                    setPartForm((prev) => ({ ...prev, supplierDiscountSnapshotPercent: event.target.value }))
                  }
                  onBlur={triggerPartAutosave}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Cantidad</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={partForm.quantity}
                  onChange={(event) => setPartForm((prev) => ({ ...prev, quantity: event.target.value }))}
                  onBlur={triggerPartAutosave}
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Precio venta</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={partForm.unitPriceSnapshot}
                  onChange={(event) => setPartForm((prev) => ({ ...prev, unitPriceSnapshot: event.target.value }))}
                  onBlur={triggerPartAutosave}
                />
                {suggestedSalePriceQuery.data?.suggestedSaleUnitPrice != null ? (
                  <button
                    type="button"
                    className="text-xs text-primary"
                    onClick={() =>
                      setPartForm((prev) => ({
                        ...prev,
                        unitPriceSnapshot: String(suggestedSalePriceQuery.data?.suggestedSaleUnitPrice ?? ''),
                      }))
                    }
                  >
                    Usar sugerido: {formatCurrency(suggestedSalePriceQuery.data.suggestedSaleUnitPrice)}
                  </button>
                ) : null}
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Descuento €</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={partForm.discountAmount}
                  onChange={(event) => setPartForm((prev) => ({ ...prev, discountAmount: event.target.value }))}
                  onBlur={triggerPartAutosave}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Descuento %</label>
                <input
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={partForm.saleDiscountPercent}
                  onChange={(event) => setPartForm((prev) => ({ ...prev, saleDiscountPercent: event.target.value }))}
                  onBlur={triggerPartAutosave}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tags</label>
              <input
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={partForm.tagsText}
                onChange={(event) => setPartForm((prev) => ({ ...prev, tagsText: event.target.value }))}
                onBlur={triggerPartAutosave}
              />
            </div>

            {selectedPart ? (
              <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                <PanelField label="Subtotal actual" value={formatCurrency(selectedPart.subtotalSnapshot)} />
                <PanelField label="Stock effect" value={selectedPart.stockEffect} />
                <PanelField
                  label="Proveedor"
                  value={
                    selectedPart.supplierSnapshot?.name ??
                    suppliersQuery.data?.find((supplier) => supplier.id === selectedPart.supplierIdSnapshot)?.name ??
                    '-'
                  }
                />
              </div>
            ) : null}

            <div className="flex flex-wrap justify-between gap-2">
              <div>
                {selectedPart ? (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={partDeleteMutation.isPending}
                    onClick={async () => {
                      const shouldDelete = await confirm({
                        tone: 'danger',
                        title: 'Eliminar material',
                        description: `¿Eliminar "${selectedPart.nameSnapshot}"?`,
                        confirmAction: { label: 'Eliminar', variant: 'destructive' },
                      })
                      if (!shouldDelete) return
                      partDeleteMutation.mutate()
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </Button>
                ) : null}
              </div>
              {!selectedPart ? (
                <Button type="submit" disabled={partSaveMutation.isPending}>
                  {partSaveMutation.isPending ? 'Guardando...' : 'Crear material'}
                </Button>
              ) : null}
            </div>
            {partSaveMutation.error ? <p className="text-sm text-destructive">{partSaveMutation.error.message}</p> : null}
            {partDeleteMutation.error ? <p className="text-sm text-destructive">{partDeleteMutation.error.message}</p> : null}
          </form>
        ) : null}
      </div>
    </div>
  )

  const basePanelBody = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b bg-muted/10 px-4 py-3">
        <FileText className="h-4 w-4 text-muted-foreground" />
        <h3 className="truncate text-lg font-semibold text-foreground">Orden de trabajo</h3>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="space-y-3 rounded-xl border bg-white p-4">
          <div className="grid grid-cols-2 gap-3">
            <PanelField label="OT" value={order.internalNumber} />
            <PanelField label="Creada" value={formatDate(order.createdAt)} />
          </div>
          <PanelField label="Estado" value={order.status} />
          <PanelField
            label="Consentimiento"
            value={
              order.consent
                ? `Firmado${formatConsentSignedAt(order.consent.signedAt) ? ` · ${formatConsentSignedAt(order.consent.signedAt)}` : ''}`
                : 'Pendiente'
            }
          />
          <hr className="border-border" />
          <PanelField label="Cliente" value={order.customer?.name ?? 'Sin asignar'} />
          <PanelField label="Vehículo" value={order.vehicle?.plate ?? 'Sin asignar'} />
          <hr className="border-border" />
          <div className="grid grid-cols-2 gap-3">
            <PanelField label="Kilómetros" value={order.km != null ? String(order.km) : '-'} />
            <PanelField label="Combustible" value={order.fuelLevel != null ? `${order.fuelLevel}%` : '-'} />
          </div>
          {order.notes ? (
            <>
              <hr className="border-border" />
              <div className="space-y-1">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Notas</span>
                <div className="rounded-lg border bg-muted/10 p-3 text-sm text-foreground">{order.notes}</div>
              </div>
            </>
          ) : null}
        </div>
        <WorkOrderConsentPanelBlock order={order} />
      </div>
    </div>
  )

  if (!isMobile) {
    return (
      <aside className="hidden h-full min-w-0 xl:block">
        <div className="relative h-full overflow-hidden border-l bg-white">
          {showDesktopResizeHandle && onDesktopWidthChange ? (
            <button
              type="button"
              aria-label="Redimensionar panel lateral"
              className="absolute inset-y-0 left-0 z-30 hidden w-3 -translate-x-1.5 cursor-col-resize bg-transparent xl:block"
              onDoubleClick={() => onDesktopWidthChange(380)}
              onPointerDown={(event) => {
                if (event.button !== 0) return
                event.preventDefault()

                const startX = event.clientX
                const startWidth = desktopWidth

                document.body.classList.add('cursor-col-resize', 'select-none')

                const onMove = (moveEvent: PointerEvent) => {
                  const deltaX = moveEvent.clientX - startX
                  const next = Math.min(
                    desktopMaxWidth,
                    Math.max(desktopMinWidth, Math.round(startWidth - deltaX)),
                  )
                  onDesktopWidthChange(next)
                }

                const cleanup = () => {
                  window.removeEventListener('pointermove', onMove)
                  window.removeEventListener('pointerup', onUp)
                  window.removeEventListener('pointercancel', onUp)
                  document.body.classList.remove('cursor-col-resize', 'select-none')
                  if (resizeCleanupRef.current === cleanup) {
                    resizeCleanupRef.current = null
                  }
                }

                const onUp = () => {
                  cleanup()
                }

                resizeCleanupRef.current?.()
                resizeCleanupRef.current = cleanup
                window.addEventListener('pointermove', onMove)
                window.addEventListener('pointerup', onUp, { once: true })
                window.addEventListener('pointercancel', onUp, { once: true })
              }}
            >
              <span className="sr-only">Arrastrar para cambiar ancho</span>
              <span className="absolute inset-y-6 left-1/2 w-px -translate-x-1/2 bg-border/60" />
            </button>
          ) : null}
          <div className="absolute inset-0">{basePanelBody}</div>
          <div
            className={cn(
              'absolute inset-0 bg-white transition duration-200',
              overlaySelection
                ? 'translate-x-0 opacity-100'
                : 'pointer-events-none translate-x-4 opacity-0',
            )}
            aria-hidden={!overlaySelection}
          >
            {overlaySelection ? panelBody : null}
          </div>
        </div>
      </aside>
    )
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) onCloseOverlay()
      }}
    >
      <SheetContent
        side="bottom"
        className={
          mobileDetent === 'peek'
            ? 'h-[calc(42vh-64px)] rounded-t-2xl border-t p-0 safe-bottom'
            : 'h-[calc(88vh-64px)] rounded-t-2xl border-t p-0 safe-bottom'
        }
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{panelTitle}</SheetTitle>
        </SheetHeader>
        <div className="mx-auto mt-2 h-1.5 w-12 rounded-full bg-muted" />
        {panelBody}
      </SheetContent>
    </Sheet>
  )
}
