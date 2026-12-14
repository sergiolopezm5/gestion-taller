import { useLayoutEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { createWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import type { WorkOrderQuickCreateState } from '@/features/workOrders/components/create-work-order-quick-create'
import {
  buildCreateWorkOrderPayload,
  createWorkOrderFormDefaults,
  createWorkOrderFormSchema,
  mapCreateWorkOrderServerPath,
  type CreateWorkOrderFormValues,
} from '@/features/workOrders/model/create-work-order-schema'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'

/** Nombres que ve el usuario de los campos sin control propio (para el aviso del banner). */
const FIELD_LABELS: Record<string, string> = {
  vehiclePlateText: 'Matrícula temporal',
  vehicleBrandText: 'Marca temporal',
  vehicleModelText: 'Modelo temporal',
  customerContactName: 'Cliente temporal',
  customerContactPhone: 'Teléfono temporal',
  fuelLevel: 'Nivel de combustible',
  signatureImageDataUrl: 'Firma',
}

/**
 * Estado de «Nueva OT» por encima del modal (T-0079): el formulario, las altas rápidas y el envío
 * viven en la página, así que un nuevo montaje del contenido (girar el móvil, un error de render)
 * no pierde nada. Se reinicia **al abrir**, antes de pintar: tras crear, el modal se cierra con los
 * datos a la vista y nunca se ve vacío con «Guardando…».
 */
export function useCreateWorkOrderForm({
  open,
  formId,
  onCreated,
}: {
  open: boolean
  formId: string
  /** Tras crear y refrescar las listas: el padre cierra el modal. */
  onCreated?: () => void | Promise<void>
}) {
  const queryClient = useQueryClient()
  const form = useForm<CreateWorkOrderFormValues>({
    resolver: zodResolver(createWorkOrderFormSchema),
    defaultValues: createWorkOrderFormDefaults(),
    mode: 'onTouched',
    shouldFocusError: false,
  })

  // Estado de interfaz (no son campos): altas rápidas, firmante sugerido y aviso del servidor.
  const signerNameManuallyEdited = useRef(false)
  const [serverMessage, setServerMessage] = useState<string>()
  const [isSaving, setIsSaving] = useState(false)
  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([])
  const [createdVehicles, setCreatedVehicles] = useState<Vehicle[]>([])
  const [quickCreate, setQuickCreate] = useState<WorkOrderQuickCreateState>(null)
  const [pendingVehicleInitialValue, setPendingVehicleInitialValue] = useState<string | null>(null)

  const wasOpen = useRef(open)
  useLayoutEffect(() => {
    if (open && !wasOpen.current) {
      form.reset(createWorkOrderFormDefaults())
      signerNameManuallyEdited.current = false
      setServerMessage(undefined)
      setIsSaving(false)
      setCreatedCustomers([])
      setCreatedVehicles([])
      setQuickCreate(null)
      setPendingVehicleInitialValue(null)
    }
    wasOpen.current = open
  }, [open, form])

  const mutation = useMutation({
    mutationFn: createWorkOrderRequest,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
      ])
    },
  })

  const submit = formSubmitHandler(
    form,
    async (data) => {
      setServerMessage(undefined)
      setIsSaving(true)
      try {
        try {
          await mutation.mutateAsync(buildCreateWorkOrderPayload(data))
        } catch (error) {
          setServerMessage(applyServerErrors(form, error, mapCreateWorkOrderServerPath))
          void focusFirstError(document.getElementById(formId))
          return
        }
        await onCreated?.()
      } finally {
        setIsSaving(false)
      }
    },
    { fieldLabels: FIELD_LABELS },
  )

  return {
    form,
    formId,
    submit,
    isSaving,
    serverMessage,
    signerNameManuallyEdited,
    createdCustomers,
    setCreatedCustomers,
    createdVehicles,
    setCreatedVehicles,
    quickCreate,
    setQuickCreate,
    pendingVehicleInitialValue,
    setPendingVehicleInitialValue,
  }
}

export type CreateWorkOrderFormState = ReturnType<typeof useCreateWorkOrderForm>
