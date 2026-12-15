import { describe, expect, it } from 'vitest'
import type { FieldErrors, FieldValues } from 'react-hook-form'
import { describeFormErrors, flattenFieldErrors } from '@/shared/forms/describe-errors'

const err = (message: string) => ({ type: 'custom', message })

describe('flattenFieldErrors', () => {
  it('aplana campos planos y anidados con su ruta, en orden', () => {
    const errors = {
      title: err('Muy largo'),
      jobs: [undefined, { name: err('Falta el nombre'), duration: err('Duración inválida') }],
    } as unknown as FieldErrors<FieldValues>
    expect(flattenFieldErrors(errors)).toEqual([
      ['title', 'Muy largo'],
      ['jobs.1.name', 'Falta el nombre'],
      ['jobs.1.duration', 'Duración inválida'],
    ])
  })

  it('ignora la propiedad ref, los vacíos y los mensajes en blanco', () => {
    const errors = {
      a: { type: 'x', message: '', ref: {} },
      b: undefined,
      c: { message: 'Hola', ref: { name: 'c' } },
    } as unknown as FieldErrors<FieldValues>
    expect(flattenFieldErrors(errors)).toEqual([['c', 'Hola']])
  })
})

describe('describeFormErrors', () => {
  it('sin errores devuelve undefined', () => {
    expect(describeFormErrors({})).toBeUndefined()
  })

  it('con etiqueta: «Etiqueta: mensaje» con la primera letra en minúscula; sin etiqueta, solo el mensaje', () => {
    const errors = { vehiclePlateText: err('Máximo 20 caracteres'), otro: err('Valor no válido') } as unknown as FieldErrors<FieldValues>
    expect(describeFormErrors(errors, { vehiclePlateText: 'Matrícula temporal' })).toBe(
      'No se puede guardar. Revisa: Matrícula temporal: máximo 20 caracteres; Valor no válido.',
    )
  })

  it('más de tres errores: lista tres y cuenta el resto', () => {
    const errors = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((k) => [k, err(`Error ${k}`)])) as unknown as FieldErrors<FieldValues>
    expect(describeFormErrors(errors)).toBe('No se puede guardar. Revisa: Error a; Error b; Error c (y 2 más).')
  })
})
