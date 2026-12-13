// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { WorkflowColumnRow } from '@/features/workflow/components/workflow-column-row'
import { workflowColumnSchema } from '@/features/workflow/model/workflow-column-form-schema'
import type { WorkflowColumn } from '@/features/workflow/model/types'
import { badRequest } from '@/test/render-app'

const COLUMN = {
  id: 'c1',
  name: 'En curso',
  mappedStatus: 'IN_PROGRESS',
  position: 1,
  isArchived: false,
  alertAfterMinutes: null,
  count: 0,
} as unknown as WorkflowColumn

function setup(onUpdate = vi.fn(async (_id: string, payload: Record<string, unknown>) => ({ ...COLUMN, ...payload }) as WorkflowColumn)) {
  const onError = vi.fn()
  const user = userEvent.setup()
  render(
    <ul>
      <WorkflowColumnRow
        column={COLUMN}
        index={1}
        total={3}
        busy={false}
        onUpdate={onUpdate}
        onMove={vi.fn()}
        onToggleArchive={vi.fn()}
        onError={onError}
      />
    </ul>,
  )
  return { user, onUpdate, onError, name: screen.getByLabelText('Nombre de la columna En curso') as HTMLInputElement }
}

describe('workflowColumnSchema', () => {
  it('nombre de 81 caracteres o vacío no es válido; 80 sí', () => {
    expect(workflowColumnSchema.safeParse({ name: 'a'.repeat(81), alertAfterMinutes: '' }).success).toBe(false)
    expect(workflowColumnSchema.safeParse({ name: '   ', alertAfterMinutes: '' }).success).toBe(false)
    expect(workflowColumnSchema.safeParse({ name: 'a'.repeat(80), alertAfterMinutes: '' }).success).toBe(true)
  })

  it('aviso: vacío vale; 4 min no; 5 sí; más de 60 días no; decimal no', () => {
    const check = (alertAfterMinutes: string) => workflowColumnSchema.safeParse({ name: 'x', alertAfterMinutes }).success
    expect(check('')).toBe(true)
    expect(check('4')).toBe(false)
    expect(check('5')).toBe(true)
    expect(check(String(60 * 24 * 60))).toBe(true)
    expect(check(String(60 * 24 * 60 + 1))).toBe(false)
    expect(check('7.5')).toBe(false)
  })
})

describe('WorkflowColumnRow (D-383)', () => {
  it('salir del nombre sin cambios no guarda', async () => {
    const { user, name, onUpdate } = setup()
    await user.click(name)
    await user.tab()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('un nombre cambiado se guarda al salir, recortado', async () => {
    const { user, name, onUpdate } = setup()
    await user.clear(name)
    await user.type(name, '  Taller  ')
    expect(onUpdate).not.toHaveBeenCalled()
    await user.tab()
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('c1', { name: 'Taller' }))
  })

  it('nombre vacío: error en su campo y no guarda', async () => {
    const { user, name, onUpdate } = setup()
    await user.clear(name)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('el nombre no deja pasar de 80 caracteres (el 81 no se escribe) y lo que cabe se guarda', async () => {
    const { user, name, onUpdate } = setup()
    expect(name).toHaveAttribute('maxLength', '80')
    await user.clear(name)
    await user.click(name)
    await user.paste('n'.repeat(81))
    expect(name.value).toHaveLength(80)
    expect(screen.getByText('80/80')).toBeInTheDocument()
    await user.tab()
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))
    expect((onUpdate.mock.calls[0][1] as { name: string }).name).toHaveLength(80)
  })

  it('aviso de 3 minutos: error en su campo y no guarda', async () => {
    const { user, onUpdate } = setup()
    await user.type(screen.getByLabelText(/^Minutos · Avisar tras/), '3')
    await user.tab()
    expect(await screen.findByText('El aviso mínimo es de 5 minutos')).toBeInTheDocument()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('aviso válido: guarda los minutos como número', async () => {
    const { user, onUpdate } = setup()
    await user.type(screen.getByLabelText(/^Minutos · Avisar tras/), '30')
    await user.tab()
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('c1', { alertAfterMinutes: 30 }))
  })

  it('un 400 con errors[{field:"name"}] acaba bajo el nombre, sin avisar al diálogo', async () => {
    const failing = vi.fn(async () => {
      throw badRequest([{ field: 'name', message: 'Nombre repetido' }])
    })
    const { user, name, onError } = setup(failing as never)
    await user.type(name, 'x')
    await user.tab()
    expect(await screen.findByText('Nombre repetido')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(onError).not.toHaveBeenCalled()
  })

  it('un campo desconocido va al aviso del diálogo (onError)', async () => {
    const failing = vi.fn(async () => {
      throw badRequest([{ field: 'tenantId', message: 'No permitido' }])
    })
    const { user, name, onError } = setup(failing as never)
    await user.type(name, 'x')
    await user.tab()
    await waitFor(() => expect(onError).toHaveBeenCalledWith('No permitido'))
  })
})
