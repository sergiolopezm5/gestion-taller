// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DeleteServiceDialog } from '@/features/workOrderServices/components/delete-service-dialog'
import { ReorderServicesDialog } from '@/features/workOrderServices/components/reorder-services-dialog'
import { deleteServiceFormSchema, reorderServicesFormSchema } from '@/features/workOrderServices/model/service-dialogs-schema'
import type { WorkOrderService } from '@/features/workOrderServices/model/types'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const svc = (id: string, name: string, isDefault = false) => ({ id, name, isDefault, position: 0 }) as unknown as WorkOrderService
const principal = svc('s1', '', true)
const frenos = svc('s2', 'Frenos')
const aceite = svc('s3', 'Aceite')

describe('deleteServiceFormSchema / reorderServicesFormSchema', () => {
  it('destino: solo default o general', () => {
    expect(deleteServiceFormSchema.safeParse({ destination: 'general' }).success).toBe(true)
    const bad = deleteServiceFormSchema.safeParse({ destination: 'otro' })
    expect(bad.success).toBe(false)
    if (!bad.success) expect(bad.error.issues[0].message).toBe('Elige adónde van las líneas')
  })

  it('orden: acepta una permutación exacta y rechaza repetidos, faltantes y ajenos', () => {
    const schema = reorderServicesFormSchema(['a', 'b'])
    expect(schema.safeParse({ order: ['b', 'a'] }).success).toBe(true)
    expect(schema.safeParse({ order: [] }).success).toBe(false)
    const duplicated = schema.safeParse({ order: ['a', 'a'] })
    expect(duplicated.success).toBe(false)
    if (!duplicated.success) expect(duplicated.error.issues[0].message).toMatch(/repetidos/)
    expect(schema.safeParse({ order: ['a'] }).success).toBe(false)
    expect(schema.safeParse({ order: ['a', 'x'] }).success).toBe(false)
    expect(reorderServicesFormSchema([]).safeParse({ order: [] }).success).toBe(true)
  })
})

describe('DeleteServiceDialog (T-0059)', () => {
  function setup(serviceCount: number) {
    const onConfirm = vi.fn()
    const user = userEvent.setup()
    render(
      <AppAlertProvider>
        <DeleteServiceDialog service={frenos} serviceCount={serviceCount} isSubmitting={false} onClose={vi.fn()} onConfirm={onConfirm} />
      </AppAlertProvider>,
    )
    return { user, onConfirm }
  }

  it('con 3 o más servicios se elige el destino; por defecto el principal; elegir General lo manda', async () => {
    const { user, onConfirm } = setup(3)
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(2)
    expect(radios[0]).toBeChecked()
    await user.click(radios[1])
    await user.click(screen.getByRole('button', { name: 'Eliminar servicio' }))
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(frenos, 'general'))
  })

  it('con solo 2 servicios no hay elección y las líneas van siempre al principal', async () => {
    const { user, onConfirm } = setup(2)
    expect(screen.queryByRole('radio')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Eliminar servicio' }))
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(frenos, 'default'))
  })
})

describe('ReorderServicesDialog (T-0059)', () => {
  it('sin arrastrar, guardar manda el principal primero y el resto en su orden', async () => {
    const onSave = vi.fn()
    const user = userEvent.setup()
    render(
      <AppAlertProvider>
        <ReorderServicesDialog open services={[principal, frenos, aceite]} isSubmitting={false} onClose={vi.fn()} onSave={onSave} />
      </AppAlertProvider>,
    )
    expect(screen.getByText('Siempre primero')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(['s1', 's2', 's3']))
  })
})
