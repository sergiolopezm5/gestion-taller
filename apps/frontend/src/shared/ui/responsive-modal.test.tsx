// @vitest-environment jsdom
import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setMobileViewport } from '@/test/setup'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { EntityPicker } from '@/shared/ui/entity-picker'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'

const ALERT_TITLE = '¿Descartar cambios?'

function Harness({
  onOpenChange,
  isDirty,
  withPicker,
}: {
  onOpenChange: (open: boolean) => void
  isDirty?: boolean
  withPicker?: boolean
}) {
  const [open, setOpen] = useState(true)
  const [pick, setPick] = useState<string | null>(null)
  return (
    <>
      <ResponsiveModal
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next)
          setOpen(next)
        }}
        title="Editar cliente"
        formId="f"
        isDirty={isDirty}
      >
        <form id="f">
          <label htmlFor="nombre">Nombre</label>
          <input id="nombre" />
          {/* Simula el guardado: el padre pone open=false, sin pasar por requestClose. */}
          <button type="button" onClick={() => setOpen(false)}>
            Guardado simulado
          </button>
          {withPicker ? (
            <EntityPicker
              placeholder="Elegir cliente"
              value={pick}
              items={[{ id: 'a', name: 'Ana' }]}
              getItemId={(i) => i.id}
              getItemLabel={(i) => i.name}
              onSelect={setPick}
            />
          ) : null}
        </form>
      </ResponsiveModal>
    </>
  )
}

function setup(props: { isDirty?: boolean; withPicker?: boolean } = {}) {
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <Harness onOpenChange={onOpenChange} {...props} />
    </AppAlertProvider>,
  )
  return { onOpenChange, user }
}

const closedCalls = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.filter(([v]) => v === false)

afterEach(() => setMobileViewport(false))

describe.each([
  ['escritorio (Dialog)', false],
  ['móvil (Drawer)', true],
])('ResponsiveModal en %s', (_name, mobile) => {
  const prepare = async (props: { isDirty?: boolean; withPicker?: boolean } = {}) => {
    setMobileViewport(mobile)
    const ctx = setup(props)
    await screen.findByRole('dialog', { name: 'Editar cliente' })
    return ctx
  }

  it('pulsar fuera no cierra', async () => {
    const { onOpenChange } = await prepare()
    fireEvent.pointerDown(document.body)
    fireEvent.mouseDown(document.body)
    fireEvent.pointerUp(document.body)
    fireEvent.click(document.body)
    expect(closedCalls(onOpenChange)).toHaveLength(0)
    expect(screen.getByRole('dialog', { name: 'Editar cliente' })).toBeInTheDocument()
  })

  it('la X sin cambios cierra sin preguntar', async () => {
    const { user, onOpenChange } = await prepare()
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('la X con cambios pregunta; Descartar cierra', async () => {
    const { user, onOpenChange } = await prepare()
    await user.type(screen.getByLabelText('Nombre'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(await screen.findByText(ALERT_TITLE)).toBeInTheDocument()
    expect(closedCalls(onOpenChange)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('la X con cambios pregunta; Cancelar de la alerta mantiene abierto', async () => {
    const { user, onOpenChange } = await prepare()
    await user.type(screen.getByLabelText('Nombre'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await screen.findByText(ALERT_TITLE)
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument())
    expect(closedCalls(onOpenChange)).toHaveLength(0)
    expect(screen.getByRole('dialog', { name: 'Editar cliente' })).toBeInTheDocument()
  })

  it('«Cancelar» del pie con cambios muestra la alerta', async () => {
    const { user, onOpenChange } = await prepare()
    await user.type(screen.getByLabelText('Nombre'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText(ALERT_TITLE)).toBeInTheDocument()
    expect(closedCalls(onOpenChange)).toHaveLength(0)
  })

  it('«Cancelar» del pie sin cambios cierra', async () => {
    const { user, onOpenChange } = await prepare()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('Escape con cambios muestra la alerta', async () => {
    const { user, onOpenChange } = await prepare()
    await user.type(screen.getByLabelText('Nombre'), 'Ana')
    await user.keyboard('{Escape}')
    expect(await screen.findByText(ALERT_TITLE)).toBeInTheDocument()
    expect(closedCalls(onOpenChange)).toHaveLength(0)
  })

  it('open=false desde el padre (guardar) cierra sin alerta', async () => {
    const { user } = await prepare()
    await user.type(screen.getByLabelText('Nombre'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Guardado simulado' }))
    // vaul deja el contenido montado hasta que acaba la animación (jsdom no la emite):
    // «cerrado» es que desaparece o que pasa a data-state="closed".
    await waitFor(() => {
      const dialog = screen.queryByRole('dialog', { name: 'Editar cliente', hidden: true })
      if (dialog) expect(dialog).toHaveAttribute('data-state', 'closed')
    })
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('isDirty={false} nunca pregunta', async () => {
    const { user, onOpenChange } = await prepare({ isDirty: false })
    await user.type(screen.getByLabelText('Nombre'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(screen.queryByText(ALERT_TITLE)).not.toBeInTheDocument()
  })

  it('elegir en un EntityPicker marca cambios', async () => {
    const { user, onOpenChange } = await prepare({ withPicker: true })
    await user.click(screen.getByRole('button', { name: /Elegir cliente/ }))
    await user.click(await screen.findByText('Ana'))
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(await screen.findByText(ALERT_TITLE)).toBeInTheDocument()
    expect(closedCalls(onOpenChange)).toHaveLength(0)
  })
})
