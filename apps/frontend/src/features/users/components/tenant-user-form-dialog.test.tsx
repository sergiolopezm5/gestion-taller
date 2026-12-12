// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TenantUserFormDialog } from '@/features/users/components/tenant-user-form-dialog'
import { emptyWeeklySchedule } from '@/features/planning/lib/weekly-schedule'
import type { TenantUser } from '@/features/users/model/types'
import { ApiError } from '@/shared/api/http-client'
import { badRequest, renderApp } from '@/test/render-app'

const createTenantUserRequest = vi.fn()
const updateTenantUserRequest = vi.fn()
vi.mock('@/features/users/api/users-api', () => ({
  createTenantUserRequest: (...args: unknown[]) => createTenantUserRequest(...args),
  updateTenantUserRequest: (...args: unknown[]) => updateTenantUserRequest(...args),
}))

const EXISTING = {
  id: 'u1',
  email: 'ana@taller.com',
  displayName: 'Ana',
  role: 'ADMIN',
  createdAt: '2026-01-01T00:00:00.000Z',
  isSchedulable: false,
  calendarColor: null,
  productivityPercent: 100,
  weeklySchedule: null,
} as TenantUser

const SHOP = { ...emptyWeeklySchedule(), '1': [{ start: '08:00', end: '13:00' }] }

function setup(editingUser: TenantUser | null = null) {
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  renderApp(<TenantUserFormDialog open editingUser={editingUser} shopSchedule={SHOP} onOpenChange={onOpenChange} />)
  return {
    user,
    onOpenChange,
    email: screen.getByLabelText(/^Email/),
    password: editingUser ? null : screen.getByLabelText(/^Contraseña/),
    role: screen.getByLabelText('Rol'),
    submit: () => user.click(screen.getByRole('button', { name: editingUser ? 'Guardar cambios' : 'Crear usuario' })),
  }
}

beforeEach(() => {
  createTenantUserRequest.mockReset()
  updateTenantUserRequest.mockReset()
})

describe('TenantUserFormDialog · alta (T-0061)', () => {
  it('email vacío o con formato malo: error al salir del campo', async () => {
    const { user, email } = await setup()
    await user.click(email)
    await user.tab()
    expect(await screen.findByText('Indica el email del usuario')).toBeInTheDocument()
    await user.type(email, 'sin-arroba')
    await user.tab()
    expect(await screen.findByText('El email no tiene un formato válido')).toBeInTheDocument()
  })

  it('contraseña de 7 caracteres: error al salir; 8 es válida', async () => {
    const { user, password } = setup()
    await user.type(password!, '1234567')
    await user.tab()
    expect(await screen.findByText('La contraseña debe tener al menos 8 caracteres')).toBeInTheDocument()
    await user.type(password!, '8')
    await user.tab()
    await waitFor(() => expect(screen.queryByText('La contraseña debe tener al menos 8 caracteres')).toBeNull())
  })

  it('límites: contraseña 128 y email 254 no dejan escribir de más', async () => {
    const { user, email, password } = setup()
    expect(password).toHaveAttribute('maxLength', '128')
    expect(email).toHaveAttribute('maxLength', '254')
    await user.click(password!)
    await user.paste('p'.repeat(200))
    expect((password as HTMLInputElement).value).toHaveLength(128)
    expect(screen.getByText('128/128')).toBeInTheDocument()
  })

  it('enviar vacío: foco en el email (primer error del DOM) y no se envía', async () => {
    const { email, submit } = setup()
    await submit()
    await waitFor(() => expect(email).toHaveFocus())
    expect(createTenantUserRequest).not.toHaveBeenCalled()
  })

  it('alta correcta: cuerpo con contraseña, rol y planificación; se cierra el diálogo', async () => {
    createTenantUserRequest.mockResolvedValue({ id: 'new' })
    const { user, email, password, onOpenChange, submit } = setup()
    await user.type(email, '  nuevo@taller.com ')
    await user.type(password!, 'secreta123')
    await submit()
    await waitFor(() => expect(createTenantUserRequest).toHaveBeenCalledTimes(1))
    expect(createTenantUserRequest.mock.calls[0][0]).toMatchObject({
      email: 'nuevo@taller.com',
      password: 'secreta123',
      role: 'MECHANIC',
      isSchedulable: true,
      weeklySchedule: null,
    })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('email duplicado (409): el mensaje va al campo email, no al banner, y el diálogo sigue abierto', async () => {
    createTenantUserRequest.mockRejectedValue(new ApiError('Ya existe un usuario con ese email', 409, { statusCode: 409 }))
    const { user, email, password, onOpenChange, submit } = setup()
    await user.type(email, 'ana@taller.com')
    await user.type(password!, 'secreta123')
    await submit()
    expect(await screen.findByText('Ya existe un usuario con ese email')).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(() => expect(email).toHaveFocus())
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })

  it('un 400 con errors[{field:"password"}] acaba bajo la contraseña', async () => {
    createTenantUserRequest.mockRejectedValue(badRequest([{ field: 'password', message: 'Contraseña demasiado débil' }]))
    const { user, email, password, submit } = setup()
    await user.type(email, 'x@taller.com')
    await user.type(password!, 'secreta123')
    await submit()
    expect(await screen.findByText('Contraseña demasiado débil')).toBeInTheDocument()
    expect(password).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 400 con un tramo del horario por ruta acaba en el campo de ese tramo', async () => {
    createTenantUserRequest.mockRejectedValue(badRequest([{ field: 'weeklySchedule.1.0.end', message: 'Fin no válido' }]))
    const { user, email, password, submit } = setup()
    await user.type(email, 'x@taller.com')
    await user.type(password!, 'secreta123')
    await user.click(screen.getAllByRole('switch')[1]) // horario propio
    await submit()
    expect(await screen.findByText('Tramo 1: Fin no válido')).toBeInTheDocument()
    expect(screen.getByLabelText('Lunes tramo 1 fin')).toHaveAttribute('aria-invalid', 'true')
  })

  it('con horario propio, un tramo con fin anterior al inicio falla al salir y bloquea el envío', async () => {
    const { user, email, password, submit } = setup()
    await user.type(email, 'x@taller.com')
    await user.type(password!, 'secreta123')
    await user.click(screen.getAllByRole('switch')[1])
    const end = screen.getByLabelText('Lunes tramo 1 fin')
    await user.clear(end)
    await user.type(end, '05:00')
    await user.tab()
    expect(await screen.findByText('Tramo 1: La hora de fin debe ser posterior a la de inicio')).toBeInTheDocument()
    await submit()
    expect(createTenantUserRequest).not.toHaveBeenCalled()
  })

  it('un 403 muestra el aviso de permisos en el banner', async () => {
    createTenantUserRequest.mockRejectedValue(new ApiError('Forbidden', 403, { statusCode: 403 }))
    const { user, email, password, submit } = setup()
    await user.type(email, 'x@taller.com')
    await user.type(password!, 'secreta123')
    await submit()
    expect(await screen.findByText('No tienes permiso para gestionar usuarios de este taller.')).toBeInTheDocument()
  })

  it('un campo desconocido del servidor va al banner', async () => {
    createTenantUserRequest.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { user, email, password, submit } = setup()
    await user.type(email, 'x@taller.com')
    await user.type(password!, 'secreta123')
    await submit()
    expect(await screen.findByText('No permitido')).toBeInTheDocument()
  })

  it('un error de `weeklySchedule` sin tramo no se pierde: va al banner', async () => {
    createTenantUserRequest.mockRejectedValue(badRequest([{ field: 'weeklySchedule', message: 'Horario no válido' }]))
    const { user, email, password, submit } = setup()
    await user.type(email, 'x@taller.com')
    await user.type(password!, 'secreta123')
    await submit()
    expect(await screen.findByText('Horario no válido')).toBeInTheDocument()
  })
})

describe('TenantUserFormDialog · edición (T-0061)', () => {
  it('no pide contraseña, rellena los datos y guarda sin enviarla; el rol sin cambios se mantiene', async () => {
    updateTenantUserRequest.mockResolvedValue(EXISTING)
    const { user, email, role, submit } = setup(EXISTING)
    expect(screen.queryByLabelText(/^Contraseña/)).toBeNull()
    expect(email).toHaveValue('ana@taller.com')
    expect(role).toHaveValue('ADMIN')
    await user.clear(email)
    await user.type(email, 'ana2@taller.com')
    await submit()
    await waitFor(() => expect(updateTenantUserRequest).toHaveBeenCalledTimes(1))
    const [id, body] = updateTenantUserRequest.mock.calls[0]
    expect(id).toBe('u1')
    expect(body).toMatchObject({ email: 'ana2@taller.com', role: 'ADMIN', displayName: 'Ana' })
    expect(body).not.toHaveProperty('password')
  })

  it('al editar, cambiar el rol no activa «recibe trabajo» por su cuenta', async () => {
    updateTenantUserRequest.mockResolvedValue(EXISTING)
    const { role, submit } = setup(EXISTING)
    fireEvent.change(role, { target: { value: 'MECHANIC' } })
    await submit()
    await waitFor(() => expect(updateTenantUserRequest).toHaveBeenCalled())
    expect(updateTenantUserRequest.mock.calls[0][1]).toMatchObject({ role: 'MECHANIC', isSchedulable: false })
  })

  it('email duplicado (409) al editar va al campo email', async () => {
    updateTenantUserRequest.mockRejectedValue(new ApiError('Email en uso', 409, { statusCode: 409 }))
    const { email, submit } = setup(EXISTING)
    await submit()
    expect(await screen.findByText('Email en uso')).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
  })
})
