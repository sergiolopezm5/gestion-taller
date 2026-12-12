// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CardCustomizeDialog } from '@/features/workflow/components/card-customize-dialog'
import { ALL_WORKFLOW_CARD_FIELD_KEYS, workflowCardFieldCatalog } from '@/features/workflow/model/card-fields-catalog'
import type { WorkflowCardPrefs } from '@/features/workflow/model/types'
import { ApiError } from '@/shared/api/http-client'
import { badRequest, renderApp } from '@/test/render-app'

const PREFS = {
  tenantId: 't',
  userId: 'u',
  mode: 'STANDARD',
  visibleFields: [ALL_WORKFLOW_CARD_FIELD_KEYS[0]],
  fieldOrder: ALL_WORKFLOW_CARD_FIELD_KEYS,
} as unknown as WorkflowCardPrefs

function setup(overrides: Partial<React.ComponentProps<typeof CardCustomizeDialog>> = {}) {
  const onSave = vi.fn<(payload: { mode: string; visibleFields: string[]; fieldOrder: string[] }) => Promise<void>>(async () => {})
  const props = { open: true, onOpenChange: vi.fn(), prefs: PREFS, onSave, onReset: vi.fn(async () => {}), ...overrides }
  const user = userEvent.setup()
  renderApp(<CardCustomizeDialog {...props} />)
  return { user, props, onSave, save: () => user.click(screen.getByRole('button', { name: 'Guardar' })) }
}

const firstField = workflowCardFieldCatalog[0]
const otherField = workflowCardFieldCatalog[1]

describe('CardCustomizeDialog (D-386)', () => {
  it('sin ningún campo visible, «Guardar» está desactivado', async () => {
    const { user } = setup()
    await user.click(document.getElementById(`wf-field-${firstField.key}`)!) // apaga el único visible
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })

  it('guardar envía modo, campos visibles y el orden completo', async () => {
    const { user, onSave, save } = setup()
    await user.click(document.getElementById(`wf-field-${otherField.key}`)!)
    await save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    const payload = onSave.mock.calls[0][0]
    expect(payload.mode).toBe('STANDARD')
    expect(payload.visibleFields.sort()).toEqual([firstField.key, otherField.key].sort())
    expect(payload.fieldOrder).toEqual(ALL_WORKFLOW_CARD_FIELD_KEYS)
  })

  it('un error al guardar (aunque traiga errors[]) va al banner', async () => {
    const onSave = vi.fn(async () => {
      throw badRequest([{ field: 'visibleFields', message: 'Campos no válidos' }])
    })
    const { save } = setup({ onSave })
    await save()
    expect(await screen.findByRole('alert')).toHaveTextContent('Campos no válidos')
  })

  it('un error al restablecer también se ve en el banner', async () => {
    const onReset = vi.fn(async () => {
      throw new ApiError('No se pudo restablecer', 500, {})
    })
    const { user } = setup({ onReset })
    await user.click(screen.getByRole('button', { name: 'Restablecer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo restablecer')
  })
})
