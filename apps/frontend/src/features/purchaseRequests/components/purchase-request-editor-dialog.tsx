import type { ReactNode } from 'react'
import { Package, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getInventoryRequest } from '@/features/inventory/api/inventory-api'
import {
  createPurchaseRequestRequest,
  updatePurchaseRequestRequest,
} from '@/features/purchaseRequests/api/purchase-requests-api'
import type { PurchaseRequest } from '@/features/purchaseRequests/model/types'
import { WorkOrderMaterialPicker } from '@/features/workOrders/components/work-order-material-picker'
import { MaterialLookupInput } from '@/features/workOrderServices/components/material-lookup-input'
import { ReorderableEditableTable } from '@/features/workOrderServices/components/reorderable-editable-table'
import { queryKeys } from '@/shared/api/query-keys'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { AdaptiveDrawer } from '@/shared/ui/adaptive-drawer'
import { FormModal } from '@/shared/ui/form-modal'

type FormState = {
  workOrderId: string
  vehicleId: string
  notes: string
  lines: Array<{
    id?: string
    description: string
    estimatedReference: string
    materialId: string
    quantity: string
    notes: string
  }>
}

type PurchaseRequestLineForm = FormState['lines'][number]

type LineEditorState =
  | { mode: 'create'; draft: PurchaseRequestLineForm }
  | { mode: 'edit'; index: number; draft: PurchaseRequestLineForm }
  | null

function createEmptyLine(): PurchaseRequestLineForm {
  return {
    description: '',
    estimatedReference: '',
    materialId: '',
    quantity: '1',
    notes: '',
  }
}

function createEmptyForm(): FormState {
  return {
    workOrderId: '',
    vehicleId: '',
    notes: '',
    lines: [],
  }
}

function toFormState(request: PurchaseRequest): FormState {
  return {
    workOrderId: request.workOrderId ?? '',
    vehicleId: request.vehicleId ?? '',
    notes: request.notes ?? '',
    lines:
      request.lines.length > 0
        ? request.lines.map((line) => ({
            id: line.id,
            description: line.description,
            estimatedReference: line.estimatedReference ?? '',
            materialId: line.materialId ?? '',
            quantity: String(line.quantity),
            notes: line.notes ?? '',
          }))
        : [],
  }
}

export function PurchaseRequestEditorDialog({
  open,
  canWrite,
  request,
  initialWorkOrderId,
  initialVehicleId,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  request: PurchaseRequest | null
  initialWorkOrderId?: string | null
  initialVehicleId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const isMobile = useIsMobile()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<FormState>(createEmptyForm())
  const [lineEditor, setLineEditor] = useState<LineEditorState>(null)

  useEffect(() => {
    if (!open) return
    if (request) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm(toFormState(request))
      return
    }
    const next = createEmptyForm()
    if (initialWorkOrderId) next.workOrderId = initialWorkOrderId
    if (initialVehicleId) next.vehicleId = initialVehicleId
    setForm(next)
  }, [open, request, initialVehicleId, initialWorkOrderId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!open) setLineEditor(null)
  }, [open])

  function openCreateLineDrawer() {
    setLineEditor({ mode: 'create', draft: createEmptyLine() })
  }

  function openEditLineDrawer(index: number) {
    const line = form.lines[index]
    if (!line) return
    setLineEditor({ mode: 'edit', index, draft: { ...line } })
  }

  function updateLineDraft(patch: Partial<PurchaseRequestLineForm>) {
    setLineEditor((current) =>
      current ? { ...current, draft: { ...current.draft, ...patch } } : current,
    )
  }

  function saveLineDraft() {
    if (!lineEditor || !lineEditor.draft.description.trim()) return
    const normalizedLine = {
      ...lineEditor.draft,
      description: lineEditor.draft.description.trim(),
      estimatedReference: lineEditor.draft.estimatedReference.trim(),
      quantity: lineEditor.draft.quantity.trim() || '1',
      notes: lineEditor.draft.notes.trim(),
    }

    setForm((prev) => ({
      ...prev,
      lines:
        lineEditor.mode === 'create'
          ? [...prev.lines, normalizedLine]
          : prev.lines.map((line, index) =>
              index === lineEditor.index ? normalizedLine : line,
            ),
    }))
    setLineEditor(null)
  }

  function deleteLine(index: number) {
    setForm((prev) => ({
      ...prev,
      lines: prev.lines.filter((_, currentIndex) => currentIndex !== index),
    }))
  }

  function deleteEditingLine() {
    if (!lineEditor || lineEditor.mode !== 'edit') return
    deleteLine(lineEditor.index)
    setLineEditor(null)
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        workOrderId: form.workOrderId || undefined,
        vehicleId: form.vehicleId || undefined,
        notes: form.notes || undefined,
        ...(request ? {} : { status: 'REQUESTED' }),
        lines: form.lines.map((line) => ({
          ...(line.id ? { id: line.id } : {}),
          description: line.description,
          estimatedReference: line.estimatedReference || undefined,
          materialId: line.materialId || undefined,
          quantity: line.quantity,
          notes: line.notes || undefined,
        })),
      }
      if (request) {
        return updatePurchaseRequestRequest(request.id, payload)
      }
      return createPurchaseRequestRequest(payload)
    },
    onSuccess: async (savedRequest) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchaseRequests })
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders })
      const workOrderIds = Array.from(
        new Set(
          [
            savedRequest.workOrderId ?? undefined,
            request?.workOrderId ?? undefined,
            form.workOrderId || undefined,
            initialWorkOrderId ?? undefined,
          ].filter((value): value is string => Boolean(value)),
        ),
      )
      await Promise.all(
        workOrderIds.map((workOrderId) =>
          queryClient.invalidateQueries({
            queryKey: queryKeys.workOrderProcurementSummary(workOrderId),
          }),
        ),
      )
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={request ? 'Editar solicitud de compra' : 'Nueva solicitud de compra'}
      description="Crea solicitudes de material para convertirlas luego en pedidos."
      formId="purchase-request-form"
      submitLabel={request ? 'Guardar cambios' : 'Crear solicitud'}
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite || form.lines.length === 0 || form.lines.some((line) => !line.description.trim())}
      errorMessage={mutation.error?.message}
      maxWidthClassName="sm:max-w-5xl"
    >
      <form
        id="purchase-request-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          mutation.mutate()
        }}
      >
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Notas" className="md:col-span-4">
            <textarea
              rows={3}
              value={form.notes}
              onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </Field>
        </div>

        <div className="space-y-2">
          {isMobile ? (
            <PurchaseRequestLines
              lines={form.lines}
              onAdd={openCreateLineDrawer}
              onEdit={openEditLineDrawer}
              onDelete={deleteLine}
            />
          ) : (
            <ReorderableEditableTable
              icon={<Package className="h-4 w-4" />}
              columns={[
                { key: 'ref', header: 'Referencia', width: '20%', minWidthPx: 160 },
                {
                  key: 'name',
                  header: 'Material',
                  width: '34%',
                  minWidthPx: 240,
                  multiline: true,
                  cellClassName: 'min-w-0',
                },
                { key: 'qty', header: 'Cantidad', width: '12%', minWidthPx: 88 },
                {
                  key: 'notes',
                  header: 'Notas',
                  width: '34%',
                  minWidthPx: 240,
                  multiline: true,
                  cellClassName: 'min-w-0',
                },
              ]}
              rows={form.lines.map((line, index) => ({
                id: line.id ?? `line-${index}`,
                onDelete: () => deleteLine(index),
                cells: [
                  <MaterialLookupInput
                    key={`ref-${line.id ?? index}`}
                    value={line.estimatedReference}
                    searchBy="sku"
                    dropdownWidth={360}
                    onInputChange={(value) =>
                      setForm((prev) => ({
                        ...prev,
                        lines: prev.lines.map((current, currentIndex) =>
                          currentIndex === index
                            ? { ...current, estimatedReference: value }
                            : current,
                        ),
                      }))
                    }
                    onFreeTextChange={(value) =>
                      setForm((prev) => ({
                        ...prev,
                        lines: prev.lines.map((current, currentIndex) =>
                          currentIndex === index
                            ? { ...current, estimatedReference: value }
                            : current,
                        ),
                      }))
                    }
                    onPick={(item) =>
                      setForm((prev) => ({
                        ...prev,
                        lines: prev.lines.map((current, currentIndex) =>
                          currentIndex === index
                            ? {
                                ...current,
                                materialId: item.materialId,
                                estimatedReference: item.sku,
                                description: current.description || item.name,
                              }
                            : current,
                        ),
                      }))
                    }
                  />,
                  <MaterialLookupInput
                    key={`name-${line.id ?? index}`}
                    value={line.description}
                    searchBy="name"
                    multiline
                    dropdownWidth={420}
                    onInputChange={(value) =>
                      setForm((prev) => ({
                        ...prev,
                        lines: prev.lines.map((current, currentIndex) =>
                          currentIndex === index ? { ...current, description: value } : current,
                        ),
                      }))
                    }
                    onFreeTextChange={(value) =>
                      setForm((prev) => ({
                        ...prev,
                        lines: prev.lines.map((current, currentIndex) =>
                          currentIndex === index ? { ...current, description: value } : current,
                        ),
                      }))
                    }
                    onPick={(item) =>
                      setForm((prev) => ({
                        ...prev,
                        lines: prev.lines.map((current, currentIndex) =>
                          currentIndex === index
                            ? {
                                ...current,
                                materialId: item.materialId,
                                estimatedReference: item.sku,
                                description: item.name,
                              }
                            : current,
                        ),
                      }))
                    }
                  />,
                  <Input
                    key={`qty-${line.id ?? index}`}
                    value={line.quantity}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        lines: prev.lines.map((current, currentIndex) =>
                          currentIndex === index
                            ? { ...current, quantity: event.target.value }
                            : current,
                        ),
                      }))
                    }
                  />,
                  <Input
                    key={`notes-${line.id ?? index}`}
                    value={line.notes}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        lines: prev.lines.map((current, currentIndex) =>
                          currentIndex === index ? { ...current, notes: event.target.value } : current,
                        ),
                      }))
                    }
                  />,
                ],
              }))}
              onReorder={(orderedIds) =>
                setForm((prev) => ({
                  ...prev,
                  lines: orderedIds
                    .map((id) => {
                      const index = prev.lines.findIndex(
                        (line, lineIndex) => (line.id ?? `line-${lineIndex}`) === id,
                      )
                      return index >= 0 ? prev.lines[index] : null
                    })
                    .filter((line): line is PurchaseRequestLineForm => Boolean(line)),
                }))
              }
              addLabel="Añadir Material"
              onAdd={() =>
                setForm((prev) => ({
                  ...prev,
                  lines: [...prev.lines, createEmptyLine()],
                }))
              }
            />
          )}
        </div>

        <PurchaseRequestLineDrawer
          editor={lineEditor}
          canWrite={canWrite}
          canDelete={lineEditor?.mode === 'edit'}
          onDraftChange={updateLineDraft}
          onDelete={deleteEditingLine}
          onSave={saveLineDraft}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setLineEditor(null)
          }}
        />
      </form>
    </FormModal>
  )
}

function Field({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className ? `space-y-1 ${className}` : 'space-y-1'}>
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}

function PurchaseRequestLines({
  lines,
  onAdd,
  onEdit,
  onDelete,
}: {
  lines: PurchaseRequestLineForm[]
  onAdd: () => void
  onEdit: (index: number) => void
  onDelete: (index: number) => void
}) {
  return (
    <div className="overflow-hidden rounded-xl border bg-white">
      <div className="divide-y">
        {lines.map((line, index) => {
          const reference = line.estimatedReference.trim() || 'Sin referencia'
          const description = line.description.trim() || 'Sin descripción'
          const notes = line.notes.trim()

          return (
            <div key={line.id ?? `mobile-line-${index}`} className="flex min-w-0 items-stretch">
              <button
                type="button"
                className="min-w-0 flex-1 px-3 py-3 text-left active:bg-muted/60"
                onClick={() => onEdit(index)}
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {reference}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-sm font-medium text-foreground">
                      {description}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    x {line.quantity || '—'}
                  </span>
                </div>
                {notes ? (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{notes}</p>
                ) : null}
              </button>
              {lines.length > 1 ? (
                <button
                  type="button"
                  className="grid w-11 shrink-0 place-items-center border-l text-muted-foreground active:bg-destructive/10 active:text-destructive"
                  aria-label="Eliminar material"
                  onClick={() => onDelete(index)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          )
        })}
      </div>

      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-center gap-2 border-t px-3 py-3 text-sm font-medium text-primary active:bg-primary/5"
        onClick={onAdd}
      >
        <Plus className="h-4 w-4" />
        Añadir material
      </button>
    </div>
  )
}

function PurchaseRequestLineDrawer({
  editor,
  canWrite,
  canDelete,
  onDraftChange,
  onDelete,
  onSave,
  onOpenChange,
}: {
  editor: LineEditorState
  canWrite: boolean
  canDelete: boolean
  onDraftChange: (patch: Partial<PurchaseRequestLineForm>) => void
  onDelete: () => void
  onSave: () => void
  onOpenChange: (open: boolean) => void
}) {
  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventory,
    queryFn: getInventoryRequest,
    enabled: Boolean(editor),
  })
  const draft = editor?.draft ?? createEmptyLine()
  const isEditing = editor?.mode === 'edit'
  const canSave = canWrite && draft.description.trim().length > 0
  const inventoryItems = inventoryQuery.data ?? []
  const selectedInventoryItemId =
    inventoryItems.find((item) => item.materialId === draft.materialId)?.id ?? ''

  return (
    <AdaptiveDrawer
      open={Boolean(editor)}
      onOpenChange={onOpenChange}
      title={isEditing ? 'Editar material' : 'Añadir material'}
      description="Material solicitado para esta orden."
      initialSnap="expanded"
      contentClassName="space-y-4"
      footer={
        isEditing ? (
          <div className="flex gap-2">
            {canDelete ? (
              <Button
                type="button"
                variant="outline"
                className="shrink-0 text-destructive"
                disabled={!canWrite}
                onClick={onDelete}
              >
                Eliminar
              </Button>
            ) : null}
            <Button type="button" className="flex-1" disabled={!canSave} onClick={onSave}>
              Guardar
            </Button>
          </div>
        ) : (
          <Button type="button" className="w-full" disabled={!canSave} onClick={onSave}>
            Añadir
          </Button>
        )
      }
    >
      <Field label="Material de inventario">
        <WorkOrderMaterialPicker
          items={inventoryItems}
          value={selectedInventoryItemId}
          allowCreate={false}
          disabled={inventoryQuery.isLoading || !canWrite}
          onSelect={(inventoryItemId) => {
            const item = inventoryItems.find((current) => current.id === inventoryItemId)
            if (!item) {
              onDraftChange({ materialId: '', estimatedReference: '' })
              return
            }
            onDraftChange({
              materialId: item.materialId,
              estimatedReference: item.material.sku ?? '',
              description: item.material.name,
            })
          }}
        />
      </Field>

      <Field label="Material / descripción">
        <textarea
          rows={3}
          value={draft.description}
          onChange={(event) => onDraftChange({ description: event.target.value })}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm"
        />
      </Field>

      <Field label="Cantidad">
        <Input
          inputMode="decimal"
          value={draft.quantity}
          onChange={(event) => onDraftChange({ quantity: event.target.value })}
        />
      </Field>

      <Field label="Notas">
        <textarea
          rows={3}
          value={draft.notes}
          onChange={(event) => onDraftChange({ notes: event.target.value })}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm"
        />
      </Field>
    </AdaptiveDrawer>
  )
}
