// @vitest-environment jsdom
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AgendaEventForm } from '@/features/agenda/components/agenda-event-form'
import { ApiError } from '@/shared/api/http-client'

vi.mock('@/features/planning/hooks/use-planning', () => ({ useCapacityResources: () => ({ data: undefined }) }))

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup({ defaultTitle, ...props }: Partial<React.ComponentProps<typeof AgendaEventForm>> & { defaultTitle?: string } = {}) {
  const onSubmit = vi.fn<(payload: unknown) => Promise<void>>().mockResolvedValue(undefined)
  const onServerError = vi.fn()
  const user = userEvent.setup()
  render(
    <>
      <AgendaEventForm formId="agenda" mode="create" onSubmit={onSubmit} onServerError={onServerError} {...props} />
      <button type="submit" form="agenda">
        Guardar
      </button>
    </>,
  )
  if (defaultTitle) fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: defaultTitle } })
  return {
    user,
    onSubmit,
    onServerError,
    title: () => screen.getByLabelText(/^Título/),
    start: () => screen.getByLabelText(/^Empieza|^Desde el día/),
    end: () => screen.getByLabelText(/^Termina|^Hasta el día/),
    notes: () => screen.getByLabelText('Notas'),
    submit: () => user.click(screen.getByRole('button', { name: 'Guardar' })),
  }
}

describe('AgendaEventForm (T-0059)', () => {
  it('salir del título vacío: «Obligatorio» en su campo', async () => {
    const { user, title } = setup({ defaultStartLocal: '2026-12-14T09:00', defaultEndLocal: '2026-12-14T10:00' })
    // El tipo por defecto (Ausencia) rellena el título solo al cambiarlo: lo vaciamos.
    await user.clear(title())
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(title()).toHaveAttribute('aria-invalid', 'true')
  })

  it('el final igual o anterior al inicio: error en el final al salir; al corregirlo desaparece', async () => {
    const { user, end } = setup({ defaultStartLocal: '2026-12-14T10:00', defaultEndLocal: '2026-12-14T10:00' })
    await user.click(end())
    await user.tab()
    expect(await screen.findByText('El final debe ser posterior al inicio.')).toBeInTheDocument()
    expect(end()).toHaveAttribute('aria-invalid', 'true')
    fireEvent.change(end(), { target: { value: '2026-12-14T11:00' } })
    await waitFor(() => expect(end()).not.toHaveAttribute('aria-invalid'))
  })

  it('con el final ya tocado, cambiar el inicio revalida el final', async () => {
    const { user, start, end } = setup({ defaultTitle: 'Vacaciones', defaultStartLocal: '2026-12-14T09:00', defaultEndLocal: '2026-12-14T10:00' })
    await user.click(end())
    await user.tab()
    expect(end()).not.toHaveAttribute('aria-invalid')
    fireEvent.change(start(), { target: { value: '2026-12-14T12:00' } })
    await waitFor(() => expect(end()).toHaveAttribute('aria-invalid', 'true'))
  })

  it('enviar sin fechas y sin título: errores en inicio, final y título; foco en el título (primero del DOM)', async () => {
    const { user, title, start, end, submit, onSubmit } = setup()
    await user.clear(title())
    await submit()
    await waitFor(() => expect(title()).toHaveFocus())
    expect(start()).toHaveAttribute('aria-invalid', 'true')
    expect(end()).toHaveAttribute('aria-invalid', 'true')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('con título y solo el final mal, el foco va al final', async () => {
    const { submit, end } = setup({ defaultTitle: 'Vacaciones', defaultStartLocal: '2026-12-14T10:00', defaultEndLocal: '2026-12-14T09:00' })
    await submit()
    await waitFor(() => expect(end()).toHaveFocus())
  })

  it('maxLength y contador: título 200, notas 2000', async () => {
    const { user, title, notes } = setup()
    expect(title()).toHaveAttribute('maxLength', '200')
    expect(notes()).toHaveAttribute('maxLength', '2000')
    await user.click(title())
    await user.clear(title())
    await user.paste('t'.repeat(250))
    expect((title() as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
    expect(screen.getByText('0/2000')).toBeInTheDocument()
  })

  it('un 400 con startAt acaba en el inicio (fieldMap startAt→startLocal), sin banner y con foco', async () => {
    const { submit, onSubmit, onServerError, start } = setup({ defaultTitle: 'Vacaciones', defaultStartLocal: '2026-12-14T09:00', defaultEndLocal: '2026-12-14T10:00' })
    onSubmit.mockRejectedValue(badRequest([{ field: 'startAt', message: 'Fecha de inicio no válida' }]))
    await submit()
    expect(await screen.findByText('Fecha de inicio no válida')).toBeInTheDocument()
    expect(start()).toHaveAttribute('aria-invalid', 'true')
    expect(onServerError).toHaveBeenLastCalledWith(undefined)
    await waitFor(() => expect(start()).toHaveFocus())
  })

  it('un 400 con endAt acaba en el final; con userId acaba en «¿A quién afecta?»', async () => {
    const { submit, onSubmit, end } = setup({ defaultTitle: 'Vacaciones', defaultStartLocal: '2026-12-14T09:00', defaultEndLocal: '2026-12-14T10:00' })
    onSubmit.mockRejectedValue(
      badRequest([
        { field: 'endAt', message: 'Fin no válido' },
        { field: 'userId', message: 'Mecánico no válido' },
      ]),
    )
    await submit()
    expect(await screen.findByText('Fin no válido')).toBeInTheDocument()
    expect(end()).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Mecánico no válido')).toBeInTheDocument()
    expect(screen.getByLabelText('¿A quién afecta?')).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 400 sin campo conocido va a onServerError', async () => {
    const { submit, onSubmit, onServerError } = setup({ defaultTitle: 'Vacaciones', defaultStartLocal: '2026-12-14T09:00', defaultEndLocal: '2026-12-14T10:00' })
    onSubmit.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    await submit()
    await waitFor(() => expect(onServerError).toHaveBeenLastCalledWith('No permitido'))
  })

  it('evento externo (metadataOnly): un 400 con startAt va al banner, no a un campo que no existe', async () => {
    const { submit, onSubmit, onServerError } = setup({ mode: 'edit', metadataOnly: true })
    onSubmit.mockRejectedValue(badRequest([{ field: 'startAt', message: 'Inicio no válido' }]))
    await submit()
    await waitFor(() => expect(onServerError).toHaveBeenLastCalledWith('Inicio no válido'))
  })

  it('«todo el día»: el último día no puede ser anterior al primero', async () => {
    const { user, end, submit } = setup({ defaultTitle: 'Vacaciones', defaultStartLocal: '2026-12-14T09:00', defaultEndLocal: '2026-12-13T10:00' })
    await user.click(screen.getAllByRole('switch')[0])
    await submit()
    expect(await screen.findByText('El último día no puede ser anterior al primero.')).toBeInTheDocument()
    expect(end()).toHaveAttribute('aria-invalid', 'true')
  })
})
