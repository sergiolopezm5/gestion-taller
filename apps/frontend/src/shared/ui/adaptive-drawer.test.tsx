// @vitest-environment jsdom
import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setMobileViewport } from '@/test/setup'
import { AdaptiveDrawer } from '@/shared/ui/adaptive-drawer'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const ALERT_TITLE = '¿Descartar cambios?'

function Harness({
  onOpenChange,
  isDirty,
  onRequestClose,
}: {
  onOpenChange: (open: boolean) => void
  isDirty?: boolean
  onRequestClose?: () => boolean | Promise<boolean>
}) {
  const [open, setOpen] = useState(true)
  return (
    <AdaptiveDrawer
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        setOpen(next)
      }}
      title="Detalle"
      isDirty={isDirty}
      onRequestClose={onRequestClose}
      footer={
        <button type="button" onClick={() => setOpen(false)}>
          Guardado simulado
        </button>
      }
    >
      <label htmlFor="nota">Nota</label>
      <input id="nota" />
    </AdaptiveDrawer>
  )
}

async function prepare(props: {
  isDirty?: boolean
  onRequestClose?: () => boolean | Promise<boolean>
} = {}) {
  setMobileViewport(true)
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <Harness onOpenChange={onOpenChange} {...props} />
    </AppAlertProvider>,
  )
  await screen.findByRole('dialog', { name: 'Detalle' })
  return { onOpenChange, user }
}

const closedCalls = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.filter(([v]) => v === false)

afterEach(() => setMobileViewport(false))

describe('AdaptiveDrawer', () => {
  it('pulsar fuera no cierra', async () => {
    const { onOpenChange } = await prepare()
    fireEvent.pointerDown(document.body)
    fireEvent.mouseDown(document.body)
    fireEvent.pointerUp(document.body)
    fireEvent.click(document.body)
    expect(closedCalls(onOpenChange)).toHaveLength(0)
    expect(screen.getByRole('dialog', { name: 'Detalle' })).toBeInTheDocument()
  })

  it('la X sin cambios cierra sin preguntar', async () => {
    const { user, onOpenChange } = await prepare()
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('la X con cambios abre la alerta y no cierra hasta confirmar', async () => {
    const { user, onOpenChange } = await prepare()
    await user.type(screen.getByLabelText('Nota'), 'x')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(await screen.findByText(ALERT_TITLE)).toBeInTheDocument()
    expect(closedCalls(onOpenChange)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('Escape con cambios abre la alerta', async () => {
    const { user, onOpenChange } = await prepare()
    await user.type(screen.getByLabelText('Nota'), 'x')
    await user.keyboard('{Escape}')
    expect(await screen.findByText(ALERT_TITLE)).toBeInTheDocument()
    expect(closedCalls(onOpenChange)).toHaveLength(0)
  })

  it('open=false desde el pie (guardar) cierra sin alerta', async () => {
    const { user } = await prepare()
    await user.type(screen.getByLabelText('Nota'), 'x')
    // fireEvent: el pie vive en un portal con `pointer-events-auto` (Tailwind), que jsdom no aplica,
    // y user-event respeta el `pointer-events: none` que Radix pone en el body.
    fireEvent.click(screen.getByRole('button', { name: 'Guardado simulado', hidden: true }))
    // vaul mantiene el contenido hasta que acaba la animación (jsdom no la emite).
    await waitFor(() => {
      const dialog = screen.queryByRole('dialog', { name: 'Detalle', hidden: true })
      if (dialog) expect(dialog).toHaveAttribute('data-state', 'closed')
    })
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('isDirty={false} nunca pregunta', async () => {
    const { user, onOpenChange } = await prepare({ isDirty: false })
    await user.type(screen.getByLabelText('Nota'), 'x')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('con onRequestClose propio manda ese, sin la alerta genérica, y cierra si devuelve true', async () => {
    const onRequestClose = vi.fn().mockResolvedValue(true)
    const { user, onOpenChange } = await prepare({ onRequestClose })
    await user.type(screen.getByLabelText('Nota'), 'x')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(onRequestClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('con onRequestClose propio que devuelve false no cierra', async () => {
    const onRequestClose = vi.fn().mockResolvedValue(false)
    const { user, onOpenChange } = await prepare({ onRequestClose })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(onRequestClose).toHaveBeenCalledTimes(1))
    expect(closedCalls(onOpenChange)).toHaveLength(0)
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })
})
