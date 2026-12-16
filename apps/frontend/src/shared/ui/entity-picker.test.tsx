// @vitest-environment jsdom
import { useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setMobileViewport } from '@/test/setup'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'
import { EntityPicker } from './entity-picker'

const items = [
  { id: 'a', name: 'Ana' },
  { id: 'b', name: 'Beto' },
  { id: 'c', name: 'Carla' },
]

function renderPicker(extra: Record<string, unknown> = {}) {
  return render(
    <EntityPicker
      placeholder="Elige cliente"
      searchPlaceholder="Buscar cliente..."
      value={null}
      items={items}
      getItemId={(item) => item.id}
      getItemLabel={(item) => item.name}
      onSelect={() => {}}
      {...extra}
    />,
  )
}

describe('EntityPicker · foco y teclado', () => {
  it('al abrir, el foco está en el buscador sin pasar autoFocusSearch', async () => {
    renderPicker()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await waitFor(() => expect(document.activeElement).toBe(search))
  })

  it('con autoFocusSearch={false} explícito el foco no se fuerza al buscador', async () => {
    renderPicker({ autoFocusSearch: false })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(document.activeElement).not.toBe(search)
  })

  it('↓ desde el buscador va a la primera opción y las flechas se mueven por la lista', async () => {
    renderPicker()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await waitFor(() => expect(document.activeElement).toBe(search))

    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ana' }))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Beto' }))
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(document.activeElement).toBe(search)
  })

  it('Escape cierra el selector desde el buscador', async () => {
    renderPicker()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await waitFor(() => expect(document.activeElement).toBe(search))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByPlaceholderText('Buscar cliente...')).toBeNull())
  })

  it('Enter sobre una opción la elige y cierra', async () => {
    const picked: Array<string | null> = []
    renderPicker({ onSelect: (id: string | null) => picked.push(id) })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    await screen.findByPlaceholderText('Buscar cliente...')
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(picked).toEqual(['b'])
    await waitFor(() => expect(screen.queryByPlaceholderText('Buscar cliente...')).toBeNull())
  })

  it('sin resultados ↓ no rompe y el foco sigue en el buscador', async () => {
    renderPicker()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await user.type(search, 'zzz')
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(search)
  })
})

describe('EntityPicker · crear conserva lo escrito (T-0077)', () => {
  async function typeAndOpen(user: ReturnType<typeof userEvent.setup>, text: string) {
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    await user.type(search, text)
  }

  it('crear en línea: avisa a onCloseWithSearch con el texto antes de onCreateNew', async () => {
    const calls: string[] = []
    renderPicker({
      inlineCreate: true,
      createLabel: 'Nuevo cliente',
      onCloseWithSearch: (text: string) => calls.push(`close:${text}`),
      onCreateNew: (text?: string) => calls.push(`create:${text}`),
    })
    const user = userEvent.setup()
    await typeAndOpen(user, 'Dani')
    await user.click(screen.getByRole('button', { name: 'Nuevo cliente' }))
    expect(calls).toEqual(['close:Dani', 'create:Dani'])
    await waitFor(() => expect(screen.queryByPlaceholderText('Buscar cliente...')).toBeNull())
  })

  it('crear desde la lista: también deja el texto como valor temporal', async () => {
    const onCloseWithSearch = vi.fn()
    const onCreateNew = vi.fn()
    renderPicker({ createLabel: 'Nuevo cliente', onCloseWithSearch, onCreateNew })
    const user = userEvent.setup()
    await typeAndOpen(user, 'Dani')
    await user.click(screen.getByRole('button', { name: /Nuevo cliente/ }))
    expect(onCloseWithSearch).toHaveBeenCalledWith('Dani')
    expect(onCreateNew).toHaveBeenCalledWith('Dani')
    expect(onCloseWithSearch.mock.invocationCallOrder[0]).toBeLessThan(onCreateNew.mock.invocationCallOrder[0])
  })

  it('crear sin texto no llama a onCloseWithSearch', async () => {
    const onCloseWithSearch = vi.fn()
    const onCreateNew = vi.fn()
    renderPicker({ inlineCreate: true, createLabel: 'Nuevo cliente', onCloseWithSearch, onCreateNew })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    await user.click(await screen.findByRole('button', { name: 'Nuevo cliente' }))
    expect(onCloseWithSearch).not.toHaveBeenCalled()
    expect(onCreateNew).toHaveBeenCalledWith('')
  })

  it('sin onCloseWithSearch: crear y cancelar, al reabrir la búsqueda conserva el texto hasta elegir algo', async () => {
    renderPicker({ inlineCreate: true, createLabel: 'Nuevo cliente', onCreateNew: () => {} })
    const user = userEvent.setup()
    await typeAndOpen(user, 'Dani')
    await user.click(screen.getByRole('button', { name: 'Nuevo cliente' }))
    await waitFor(() => expect(screen.queryByPlaceholderText('Buscar cliente...')).toBeNull())

    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    expect(await screen.findByPlaceholderText('Buscar cliente...')).toHaveValue('Dani')

    // Elegir una opción olvida el texto recordado.
    await user.clear(screen.getByPlaceholderText('Buscar cliente...'))
    await user.click(screen.getByRole('button', { name: 'Ana' }))
    await waitFor(() => expect(screen.queryByPlaceholderText('Buscar cliente...')).toBeNull())
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    expect(await screen.findByPlaceholderText('Buscar cliente...')).toHaveValue('')
  })

  it('sin onCloseWithSearch: si el valor cambió (se creó la entidad), al reabrir no vuelve el texto', async () => {
    const props = {
      placeholder: 'Elige cliente',
      searchPlaceholder: 'Buscar cliente...',
      items,
      getItemId: (item: (typeof items)[number]) => item.id,
      getItemLabel: (item: (typeof items)[number]) => item.name,
      onSelect: () => {},
      inlineCreate: true,
      createLabel: 'Nuevo cliente',
      onCreateNew: () => {},
    }
    const { rerender } = render(<EntityPicker {...props} value={null} />)
    const user = userEvent.setup()
    await typeAndOpen(user, 'Dani')
    await user.click(screen.getByRole('button', { name: 'Nuevo cliente' }))
    rerender(<EntityPicker {...props} value="b" />)
    await user.click(screen.getByRole('button', { name: /Beto/ }))
    expect(await screen.findByPlaceholderText('Buscar cliente...')).toHaveValue('')
  })
})

describe('EntityPicker · scroll dentro de un modal (T-0085, desplegables de IADA)', () => {
  // El bloqueo de scroll de Radix Dialog (react-remove-scroll) está en el overlay y solo reconoce
  // como suyo el contenido del diálogo: la lista, en un portal, quedaba fuera y le cancelaba la
  // rueda (escritorio) y el arrastre (móvil, el Drawer usa el mismo overlay).
  const many = Array.from({ length: 30 }, (_, index) => ({ id: `m${index}`, name: `Marca ${index}` }))

  async function openInsideDialog() {
    const { Dialog, DialogContent, DialogTitle } = await import('@/components/ui/dialog')
    render(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>IADA</DialogTitle>
          <EntityPicker
            placeholder="Elige la marca"
            searchPlaceholder="Buscar marca…"
            value={null}
            items={many}
            getItemId={(item) => item.id}
            getItemLabel={(item) => item.name}
            onSelect={() => {}}
            maxVisibleItems={4}
            autoFocusSearch={false}
          />
        </DialogContent>
      </Dialog>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Elige la marca/ }))
    return screen.findByRole('button', { name: 'Marca 10' })
  }

  it('la rueda sobre la lista no se cancela', async () => {
    const item = await openInsideDialog()
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 })
    item.dispatchEvent(wheel)
    expect(wheel.defaultPrevented).toBe(false)
  })

  it('el arrastre táctil sobre la lista no se cancela', async () => {
    const item = await openInsideDialog()
    const touch = new Event('touchmove', { bubbles: true, cancelable: true })
    item.dispatchEvent(touch)
    expect(touch.defaultPrevented).toBe(false)
  })

  it('fuera de la lista el modal sigue bloqueando el scroll del fondo', async () => {
    await openInsideDialog()
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 })
    document.body.dispatchEvent(wheel)
    expect(wheel.defaultPrevented).toBe(true)
  })
})

describe('EntityPicker · táctil: capa a pantalla completa (T-0092)', () => {
  const originalMatchMedia = window.matchMedia

  afterEach(() => {
    setMobileViewport(false)
    window.matchMedia = originalMatchMedia
    Reflect.deleteProperty(window, 'visualViewport')
  })

  async function openSheet(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    return screen.findByRole('dialog', { name: 'Elige cliente' })
  }

  it('en móvil abre una capa modal (no el desplegable); elegir avisa, cierra y devuelve el foco', async () => {
    setMobileViewport(true)
    const onSelect = vi.fn()
    renderPicker({ onSelect })
    const user = userEvent.setup()
    const dialog = await openSheet(user)
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.queryByRole('menu')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByPlaceholderText('Buscar cliente...')))

    await user.click(screen.getByRole('button', { name: 'Beto' }))
    expect(onSelect).toHaveBeenCalledWith('b')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /Elige cliente/ })))
  })

  it('con puntero táctil (tablet ≥768 px) también abre la capa', async () => {
    window.matchMedia = ((query: string) => ({
      ...originalMatchMedia(query),
      matches: query === '(pointer: coarse)',
    })) as typeof window.matchMedia
    renderPicker()
    const user = userEvent.setup()
    await openSheet(user)
  })

  it('sin autoFocusSearch el foco no va al buscador (no se abre el teclado)', async () => {
    setMobileViewport(true)
    renderPicker({ autoFocusSearch: false })
    const user = userEvent.setup()
    await openSheet(user)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(document.activeElement).not.toBe(screen.getByPlaceholderText('Buscar cliente...'))
  })

  it('Enter con texto lo deja como valor temporal y cierra', async () => {
    setMobileViewport(true)
    const onCloseWithSearch = vi.fn()
    renderPicker({ onCloseWithSearch })
    const user = userEvent.setup()
    await openSheet(user)
    await user.type(screen.getByPlaceholderText('Buscar cliente...'), 'Dani{Enter}')
    expect(onCloseWithSearch).toHaveBeenCalledWith('Dani')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('crear conserva lo escrito: onCloseWithSearch antes de onCreateNew', async () => {
    setMobileViewport(true)
    const calls: string[] = []
    renderPicker({
      inlineCreate: true,
      createLabel: 'Nuevo cliente',
      onCloseWithSearch: (text: string) => calls.push(`close:${text}`),
      onCreateNew: (text?: string) => calls.push(`create:${text}`),
    })
    const user = userEvent.setup()
    await openSheet(user)
    await user.type(screen.getByPlaceholderText('Buscar cliente...'), 'Dani')
    await user.click(screen.getByRole('button', { name: 'Nuevo cliente' }))
    expect(calls).toEqual(['close:Dani', 'create:Dani'])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('elegir emite `input` que llega al contenedor a través del portal (useDirtyGuard)', async () => {
    setMobileViewport(true)
    const onInputCapture = vi.fn()
    render(
      <div onInputCapture={onInputCapture}>
        <EntityPicker
          placeholder="Elige cliente"
          value={null}
          items={items}
          getItemId={(item) => item.id}
          getItemLabel={(item) => item.name}
          onSelect={() => {}}
          autoFocusSearch={false}
        />
      </div>,
    )
    const user = userEvent.setup()
    await openSheet(user)
    await user.click(screen.getByRole('button', { name: 'Ana' }))
    expect(onInputCapture).toHaveBeenCalled()
  })

  it('la presentación se fija al abrir: cruzar los 767 px con la capa abierta no la cambia', async () => {
    setMobileViewport(true)
    renderPicker()
    const user = userEvent.setup()
    await openSheet(user)
    act(() => setMobileViewport(false))
    expect(screen.getByRole('dialog', { name: 'Elige cliente' })).toBeInTheDocument()
    expect(screen.queryByRole('menu')).toBeNull()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(screen.getByRole('button', { name: /Elige cliente/ }))
    expect(await screen.findByRole('menu')).toBeInTheDocument()
  })

  describe('dentro de un formulario en móvil (Drawer de ResponsiveModal)', () => {
    function FormWithPicker({ onModalOpenChange }: { onModalOpenChange: (open: boolean) => void }) {
      const [pick, setPick] = useState<string | null>(null)
      return (
        <ResponsiveModal open onOpenChange={onModalOpenChange} title="Nueva cita" formId="f">
          <form id="f">
            <input aria-label="Notas" />
            <EntityPicker
              placeholder="Elige cliente"
              searchPlaceholder="Buscar cliente..."
              value={pick}
              items={items}
              getItemId={(item) => item.id}
              getItemLabel={(item) => item.name}
              onSelect={setPick}
            />
          </form>
        </ResponsiveModal>
      )
    }

    async function openInsideForm() {
      setMobileViewport(true)
      const onModalOpenChange = vi.fn()
      const user = userEvent.setup()
      render(
        <AppAlertProvider>
          <FormWithPicker onModalOpenChange={onModalOpenChange} />
        </AppAlertProvider>,
      )
      await screen.findByRole('dialog', { name: 'Nueva cita' })
      // El formulario tiene cambios: un cierre del modal por error preguntaría «¿Descartar cambios?».
      await user.type(screen.getByLabelText('Notas'), 'x')
      await openSheet(user)
      return { user, onModalOpenChange }
    }

    it('la X cierra solo el selector', async () => {
      const { user, onModalOpenChange } = await openInsideForm()
      await user.click(screen.getByRole('button', { name: 'Cerrar' }))
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Elige cliente' })).toBeNull())
      expect(screen.getByRole('dialog', { name: 'Nueva cita' })).toBeInTheDocument()
      expect(screen.queryByText('¿Descartar cambios?')).toBeNull()
      expect(onModalOpenChange).not.toHaveBeenCalled()
    })

    it('Escape cierra solo el selector', async () => {
      const { user, onModalOpenChange } = await openInsideForm()
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Elige cliente' })).toBeNull())
      expect(screen.getByRole('dialog', { name: 'Nueva cita' })).toBeInTheDocument()
      expect(screen.queryByText('¿Descartar cambios?')).toBeNull()
      expect(onModalOpenChange).not.toHaveBeenCalled()
    })
  })

  it('regresión del bug: la capa se ajusta al visual viewport (por encima del teclado) y lo sigue', async () => {
    // iPhone con el teclado abierto: solo se ve una franja de 400 px, desplazada 120 px.
    const viewport = Object.assign(new EventTarget(), { width: 390, height: 400, offsetTop: 120, offsetLeft: 0 })
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
    setMobileViewport(true)
    renderPicker()
    const user = userEvent.setup()
    const dialog = await openSheet(user)
    expect(dialog.style.top).toBe('120px')
    expect(dialog.style.height).toBe('400px')
    expect(dialog.style.width).toBe('390px')

    // ✓ de iOS: el teclado se cierra y la capa llega hasta abajo.
    act(() => {
      Object.assign(viewport, { height: window.innerHeight, offsetTop: 0 })
      viewport.dispatchEvent(new Event('resize'))
    })
    expect(dialog.style.top).toBe('0px')
    expect(dialog.style.height).toBe(`${window.innerHeight}px`)
  })
})
