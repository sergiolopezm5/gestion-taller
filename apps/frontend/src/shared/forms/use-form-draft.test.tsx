// @vitest-environment jsdom
import { useLayoutEffect } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm, useWatch } from 'react-hook-form'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blockDraftWrites, draftKey, unblockDraftWrites } from '@/shared/forms/form-draft-storage'
import { useFormDraft } from '@/shared/forms/use-form-draft'

vi.mock('@/features/auth/model/auth-store', async () => (await import('@/test/auth-mock')).authStoreMock())

const KEY = draftKey({ tenantId: 't1', userId: 'u1', form: 'prueba' })
type Values = { title: string; sig: string }
let api: ReturnType<typeof useFormDraft<Values>>

function Harness({ open = true }: { open?: boolean }) {
  const form = useForm<Values>({ defaultValues: { title: '', sig: '' } })
  const draft = useFormDraft({ form, formName: 'prueba', enabled: open, schemaVersion: 1, signatureField: 'sig' })
  useLayoutEffect(() => {
    api = draft
  })
  const sig = useWatch({ control: form.control, name: 'sig' })
  const { restore } = draft
  useLayoutEffect(() => {
    if (!open) return
    const restored = restore()
    if (restored) form.reset(restored.values, { keepDefaultValues: true })
  }, [open, form, restore])
  return (
    <>
      <input aria-label="Título" {...form.register('title')} />
      <button type="button" onClick={() => form.setValue('sig', 'data:image/png;base64,FIRMA', { shouldDirty: true })}>
        Firmar
      </button>
      <span data-testid="sig">{sig}</span>
      <span data-testid="dirty">{String(form.formState.isDirty)}</span>
    </>
  )
}

beforeEach(() => {
  localStorage.clear()
  unblockDraftWrites()
})
afterEach(() => vi.useRealTimers())

describe('useFormDraft (T-0080)', () => {
  it('rellenar y firmar, desmontar y montar de nuevo restaura todo, firma incluida', async () => {
    const user = userEvent.setup()
    const first = render(<Harness />)
    await user.type(screen.getByLabelText('Título'), 'Frenos')
    await user.click(screen.getByRole('button', { name: 'Firmar' }))
    first.unmount()

    render(<Harness />)
    expect(screen.getByLabelText('Título')).toHaveValue('Frenos')
    expect(screen.getByTestId('sig')).toHaveTextContent('FIRMA')
    expect(screen.getByTestId('dirty')).toHaveTextContent('true')
    expect(api.restoredAt).not.toBeNull()
  })

  it('un formulario limpio no escribe', () => {
    const view = render(<Harness />)
    view.unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('guarda con debounce de 500 ms', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<Harness />)
    await user.type(screen.getByLabelText('Título'), 'a')
    expect(localStorage.getItem(KEY)).toBeNull()
    await act(async () => void vi.advanceTimersByTime(600))
    expect(localStorage.getItem(KEY)).not.toBeNull()
  })

  it('clear() borra y no vuelve a escribir al desmontar', async () => {
    const user = userEvent.setup()
    const view = render(<Harness />)
    await user.type(screen.getByLabelText('Título'), 'x')
    act(() => api.flush())
    expect(localStorage.getItem(KEY)).not.toBeNull()
    act(() => api.clear())
    view.unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('tras cerrar sesión (bloqueado) un flush tardío no escribe', async () => {
    const user = userEvent.setup()
    const view = render(<Harness />)
    await user.type(screen.getByLabelText('Título'), 'x')
    blockDraftWrites()
    act(() => api.flush())
    view.unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('guarda al ocultar la página', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.type(screen.getByLabelText('Título'), 'x')
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(localStorage.getItem(KEY)).not.toBeNull()
  })

  it('con setItem roto el formulario sigue funcionando', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('modo privado')
    })
    const user = userEvent.setup()
    render(<Harness />)
    await user.type(screen.getByLabelText('Título'), 'x')
    act(() => api.flush())
    expect(screen.getByLabelText('Título')).toHaveValue('x')
    vi.restoreAllMocks()
  })
})
