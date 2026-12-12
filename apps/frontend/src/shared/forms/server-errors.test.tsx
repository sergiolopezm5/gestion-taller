// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'
import { buildVisitSlots, mapAppointmentServerPath } from '@/features/appointments/lib/appointment-form-model'
import { newVisit } from '@/features/planning/lib/visits'
import { ApiError, getErrorMessage, httpRequest } from '@/shared/api/http-client'
import { SESSION_EXPIRED_MESSAGE } from '@/shared/api/session-expiry'
import { applyServerErrors, readServerFieldErrors } from '@/shared/forms/server-errors'

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError('x', 400, { statusCode: 400, error: 'Bad Request', message: errors.map((e) => e.message), errors })
}

function setup() {
  const { result } = renderHook(() => useForm<{ name: string; slots?: unknown }>({ defaultValues: { name: '' } }))
  result.current.register('name')
  return result.current
}

describe('applyServerErrors', () => {
  it('pone el error en su campo y el resto va al banner', () => {
    const form = setup()
    const banner = applyServerErrors(
      form,
      badRequest([
        { field: 'name', message: 'Máximo 200 caracteres' },
        { field: 'title', message: 'Obligatorio' },
      ]),
    )
    expect(form.getFieldState('name').error?.message).toBe('Máximo 200 caracteres')
    expect(banner).toBe('Obligatorio')
  })

  it('con fieldMap: ruta explícita aunque no esté registrada, y null al banner', () => {
    const form = setup()
    const banner = applyServerErrors(
      form,
      badRequest([
        { field: 'slots.1.label', message: 'Máximo 200 caracteres' },
        { field: 'name', message: 'Obligatorio' },
      ]),
      (path) => mapAppointmentServerPath(path, [0, 2]),
    )
    expect((form.getFieldState('visits.2' as never).error as { message?: string } | undefined)?.message).toBe('Máximo 200 caracteres')
    expect(banner).toBe('Obligatorio')
  })

  it('sin errors[] todo va al banner', () => {
    expect(applyServerErrors(setup(), new ApiError('Fallo', 500))).toBe('Fallo')
  })
})

describe('getErrorMessage con errors[] (D-374)', () => {
  it('da el primero y cuántos más hay', () => {
    expect(getErrorMessage(badRequest([{ field: 'a', message: 'Uno' }, { field: 'b', message: 'Dos' }]))).toBe('Uno (y 1 más)')
  })
})

describe('mapAppointmentServerPath', () => {
  it('reordena slots y renombra duración', () => {
    expect(mapAppointmentServerPath('slots.0.label', [2, 0, 1])).toBe('visits.2')
    expect(mapAppointmentServerPath('jobs.1.durationMinutes')).toBe('jobs.1.duration')
    expect(mapAppointmentServerPath('title')).toBeNull()
  })
})

describe('applyServerErrors: más casos', () => {
  function setupArray() {
    const { result } = renderHook(() =>
      useForm<{ name: string; items: Array<{ name: string }> }>({ defaultValues: { name: '', items: [{ name: '' }, { name: '' }] } }),
    )
    result.current.register('name')
    result.current.register('items.0.name')
    result.current.register('items.1.name')
    return result.current
  }

  it('rutas de array: el error cae en el elemento que toca', () => {
    const form = setupArray()
    const banner = applyServerErrors(form, badRequest([{ field: 'items.1.name', message: 'Obligatorio' }]))
    expect(banner).toBeUndefined()
    expect(form.getFieldState('items.1.name').error?.message).toBe('Obligatorio')
    expect(form.getFieldState('items.1.name').error?.type).toBe('server')
    expect(form.getFieldState('items.0.name').error).toBeUndefined()
  })

  it('un índice de array que no existe va al banner', () => {
    const form = setupArray()
    expect(applyServerErrors(form, badRequest([{ field: 'items.7.name', message: 'Obligatorio' }]))).toBe('Obligatorio')
  })

  it('fieldMap como objeto: renombra y manda a null al banner', () => {
    const form = setupArray()
    const banner = applyServerErrors(
      form,
      badRequest([
        { field: 'fullName', message: 'Máximo 200 caracteres' },
        { field: 'title', message: 'Obligatorio' },
      ]),
      { fullName: 'name', title: null },
    )
    expect(form.getFieldState('name').error?.message).toBe('Máximo 200 caracteres')
    expect(banner).toBe('Obligatorio')
  })

  it('fieldMap como función: undefined deja la misma ruta', () => {
    const form = setupArray()
    const banner = applyServerErrors(
      form,
      badRequest([
        { field: 'name', message: 'Uno' },
        { field: 'raro', message: 'Dos' },
      ]),
      (path) => (path === 'raro' ? null : undefined),
    )
    expect(form.getFieldState('name').error?.message).toBe('Uno')
    expect(banner).toBe('Dos')
  })

  it('campos no registrados: banner con «(y N más)» si son varios, sin repetir iguales', () => {
    const form = setupArray()
    expect(
      applyServerErrors(
        form,
        badRequest([
          { field: 'a', message: 'Uno' },
          { field: 'b', message: 'Uno' },
          { field: 'c', message: 'Dos' },
        ]),
      ),
    ).toBe('Uno (y 1 más)')
  })

  it('un error ya puesto en su campo no se repite en el banner', () => {
    const form = setupArray()
    expect(applyServerErrors(form, badRequest([{ field: 'name', message: 'Uno' }]))).toBeUndefined()
  })

  it('sin errors[] usa getErrorMessage (mensaje del payload)', () => {
    const error = new ApiError('x', 400, { message: ['Primero', 'Segundo'] })
    expect(applyServerErrors(setupArray(), error)).toBe(getErrorMessage(error))
    expect(applyServerErrors(setupArray(), new Error('Sin red'))).toBe('Sin red')
  })

  it('un 401 va al aviso de sesión aunque traiga errors[]', () => {
    const error = new ApiError(SESSION_EXPIRED_MESSAGE, 401, { errors: [{ field: 'name', message: 'Obligatorio' }] })
    const form = setupArray()
    expect(applyServerErrors(form, error)).toBe(SESSION_EXPIRED_MESSAGE)
    expect(form.getFieldState('name').error).toBeUndefined()
  })

  it('readServerFieldErrors ignora elementos mal formados', () => {
    const error = new ApiError('x', 400, { errors: [null, { field: 1, message: 'a' }, { field: 'ok', message: 'b', constraint: 'isX' }] })
    expect(readServerFieldErrors(error)).toEqual([{ field: 'ok', message: 'b', constraint: 'isX' }])
    expect(readServerFieldErrors(new Error('x'))).toEqual([])
  })
})

describe('getErrorMessage (D-374 y T-0056)', () => {
  it('un solo errors[]: su mensaje, sin «más»', () => {
    expect(getErrorMessage(badRequest([{ field: 'a', message: 'Uno' }]))).toBe('Uno')
  })

  it('varios: «(y N más)» con N = total - 1', () => {
    const many = badRequest([
      { field: 'a', message: 'Uno' },
      { field: 'b', message: 'Dos' },
      { field: 'c', message: 'Tres' },
    ])
    expect(getErrorMessage(many)).toBe('Uno (y 2 más)')
  })

  it('ApiError.message (vía httpRequest) prefiere errors[] a message[]', async () => {
    const body = { statusCode: 400, message: ['otro'], errors: [{ field: 'a', message: 'Uno' }, { field: 'b', message: 'Dos' }] }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 400 })))
    try {
      const error = await httpRequest('/customers', { method: 'POST', body: {} }).catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(ApiError)
      expect((error as ApiError).message).toBe('Uno (y 1 más)')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('sin errors[] se comporta como antes', () => {
    expect(getErrorMessage(new ApiError('Fallo', 500, { message: 'Algo falló' }))).toBe('Algo falló')
    expect(getErrorMessage(new ApiError('Fallo', 400, { message: ['a', 'b'] }))).toBe('a')
    expect(getErrorMessage(new ApiError('Fallo', 500))).toBe('Fallo')
    expect(getErrorMessage(new Error('Boom'))).toBe('Boom')
    expect(getErrorMessage({ error: 'Conflict' })).toBe('Conflict')
    expect(getErrorMessage(42)).toBe('Error desconocido')
  })

  it('401: aviso de sesión, nunca «Unauthorized»', () => {
    expect(getErrorMessage(new ApiError('Unauthorized', 401, { message: 'Unauthorized' }))).toBe(SESSION_EXPIRED_MESSAGE)
  })
})

describe('mapAppointmentServerPath con slots reordenados (T-0058)', () => {
  it('al crear, slots.k vuelve a la visita original del formulario', () => {
    // La primera visita no tiene fecha: al crear pasa al final, así que slots.0 es visits.1.
    const sinFecha = newVisit({ label: 'A', date: '', time: '' })
    const conFecha = newVisit({ label: 'B', date: '2026-12-14', time: '09:00' })
    const { originalIndex } = buildVisitSlots([sinFecha, conFecha], 'Cita', 'create')
    expect(originalIndex).toEqual([1, 0])
    expect(mapAppointmentServerPath('slots.0.label', originalIndex)).toBe('visits.1')
    expect(mapAppointmentServerPath('slots.1.startAt', originalIndex)).toBe('visits.0')
  })

  it('al editar no se reordena', () => {
    const { originalIndex } = buildVisitSlots(
      [newVisit({ label: 'A', date: '', time: '' }), newVisit({ label: 'B', date: '2026-12-14', time: '09:00' })],
      'Cita',
      'edit',
    )
    expect(originalIndex).toEqual([0, 1])
  })

  it('jobs.i.durationMinutes → jobs.i.duration; name y description igual; otros y title al banner', () => {
    expect(mapAppointmentServerPath('jobs.2.durationMinutes')).toBe('jobs.2.duration')
    expect(mapAppointmentServerPath('jobs.0.name')).toBe('jobs.0.name')
    expect(mapAppointmentServerPath('jobs.0.description')).toBe('jobs.0.description')
    expect(mapAppointmentServerPath('jobs.0.position')).toBeNull()
    expect(mapAppointmentServerPath('title')).toBeNull()
  })

  it('vehículo y cliente van a su grupo; notes a notes', () => {
    expect(mapAppointmentServerPath('vehiclePlateText')).toBe('vehicleId')
    expect(mapAppointmentServerPath('customerContactPhone')).toBe('customerId')
    expect(mapAppointmentServerPath('notes')).toBe('notes')
  })
})
