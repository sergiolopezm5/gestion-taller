// @vitest-environment jsdom
import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { setMobileViewport } from '@/test/setup'
import { formSubmitHandler } from '@/shared/forms/submit'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'

afterEach(() => setMobileViewport(false))

function Shell({ children, initialOpen = true }: { children: React.ReactNode; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen)
  return (
    <AppAlertProvider>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <ResponsiveModal open={open} onOpenChange={setOpen} title="Editar" description="Prueba" formId="f">
        {children}
      </ResponsiveModal>
    </AppAlertProvider>
  )
}

describe('ResponsiveModal: Dialog o Drawer se fija al abrir (T-0079)', () => {
  it('abierto en escritorio, pasar a móvil no remonta el contenido (mismo input, valor intacto)', async () => {
    const user = userEvent.setup()
    render(
      <Shell>
        <form id="f">
          <input aria-label="Título" />
        </form>
      </Shell>,
    )
    const input = await screen.findByLabelText('Título')
    await user.type(input, 'Embrague')
    act(() => setMobileViewport(true))
    expect(screen.getByLabelText('Título')).toBe(input)
    expect(input).toHaveValue('Embrague')
    // Sigue siendo Dialog: el Drawer de vaul marca data-vaul-drawer.
    expect(document.querySelector('[data-vaul-drawer]')).toBeNull()
  })

  it('abierto en móvil, pasar a escritorio tampoco lo remonta', async () => {
    setMobileViewport(true)
    const user = userEvent.setup()
    render(
      <Shell>
        <form id="f">
          <input aria-label="Título" />
        </form>
      </Shell>,
    )
    const input = await screen.findByLabelText('Título')
    expect(document.querySelector('[data-vaul-drawer]')).not.toBeNull()
    await user.type(input, 'Embrague')
    act(() => setMobileViewport(false))
    expect(screen.getByLabelText('Título')).toBe(input)
    expect(input).toHaveValue('Embrague')
  })

  it('al cerrar y reabrir ya usa el tamaño de pantalla actual (Drawer)', async () => {
    const user = userEvent.setup()
    render(
      <Shell>
        <form id="f">
          <input aria-label="Título" />
        </form>
      </Shell>,
    )
    await screen.findByLabelText('Título')
    act(() => setMobileViewport(true))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByLabelText('Título')).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await screen.findByLabelText('Título')
    expect(document.querySelector('[data-vaul-drawer]')).not.toBeNull()
  })
})

function Boom({ explode }: { explode: { current: boolean } }) {
  if (explode.current) throw new Error('boom')
  return <input aria-label="Título" />
}

describe('FormErrorBoundary dentro de ResponsiveModal (T-0079)', () => {
  it('un error de render se queda en el modal y «Reintentar» vuelve a pintar el formulario', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const explode = { current: true }
    const user = userEvent.setup()
    render(
      <Shell>
        <Boom explode={explode} />
      </Shell>,
    )
    expect(await screen.findByText('Algo ha fallado en este formulario')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Editar' })).toContainElement(
      screen.getByText('Algo ha fallado en este formulario'),
    )
    explode.current = false
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByLabelText('Título')).toBeInTheDocument()
    expect(screen.queryByText('Algo ha fallado en este formulario')).not.toBeInTheDocument()
    consoleError.mockRestore()
  })
})

const schema = z.object({ code: z.string().max(5, 'Máximo 5 caracteres'), name: z.string().min(1, 'Obligatorio') })
type Values = z.infer<typeof schema>

function ValidatedForm({ withControlForCode }: { withControlForCode: boolean }) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { code: '', name: 'ok' },
    shouldFocusError: false,
  })
  const code = form.formState.errors.code
  return (
    <form id="f" noValidate onSubmit={formSubmitHandler(form, () => {}, { fieldLabels: { code: 'Código' } })}>
      <input aria-label="Nombre" {...form.register('name')} aria-invalid={form.formState.errors.name ? true : undefined} />
      {withControlForCode ? (
        <input aria-label="Código" {...form.register('code')} aria-invalid={code ? true : undefined} />
      ) : (
        <button type="button" onClick={() => form.setValue('code', 'demasiado largo')}>
          Poner código
        </button>
      )}
    </form>
  )
}

describe('respaldo genérico de errores de validación sin campo (T-0079)', () => {
  it('error de zod en un campo sin control: el banner role=alert dice qué falla', async () => {
    const user = userEvent.setup()
    render(
      <Shell>
        <ValidatedForm withControlForCode={false} />
      </Shell>,
    )
    await user.click(await screen.findByRole('button', { name: 'Poner código' }))
    fireEvent.submit(document.getElementById('f')!)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No se puede guardar. Revisa: Código: máximo 5 caracteres.')
  })

  it('el banner se limpia al reenviar y no aparece si hay un campo enfocable (el foco va al campo)', async () => {
    const user = userEvent.setup()
    render(
      <Shell>
        <ValidatedForm withControlForCode />
      </Shell>,
    )
    const code = await screen.findByLabelText('Código')
    await user.click(code)
    await user.paste('demasiado largo')
    fireEvent.submit(document.getElementById('f')!)
    await waitFor(() => expect(code).toHaveFocus())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('el aviso desaparece al reenviar con el formulario ya válido', async () => {
    const user = userEvent.setup()
    render(
      <Shell>
        <ValidatedForm withControlForCode={false} />
      </Shell>,
    )
    await user.click(await screen.findByRole('button', { name: 'Poner código' }))
    fireEvent.submit(document.getElementById('f')!)
    await screen.findByRole('alert')
    // Con el nombre vacío el error de nombre sí es enfocable: el banner anterior se retira.
    await user.clear(screen.getByLabelText('Nombre'))
    fireEvent.submit(document.getElementById('f')!)
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})
