import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import '@/shared/forms/zod-es'

const firstMessage = (schema: z.ZodType, value: unknown) => {
  const result = schema.safeParse(value)
  return result.success ? null : result.error.issues[0].message
}

describe('zod en español (D-372)', () => {
  it('texto vacío con min(1): Obligatorio', () => {
    expect(firstMessage(z.string().min(1), '')).toBe('Obligatorio')
  })

  it('campo ausente o null: Obligatorio', () => {
    expect(firstMessage(z.object({ a: z.string() }), {})).toBe('Obligatorio')
    expect(firstMessage(z.string(), null)).toBe('Obligatorio')
  })

  it('tipo equivocado: Valor no válido', () => {
    expect(firstMessage(z.string(), 5)).toBe('Valor no válido')
  })

  it('máximo con singular y plural, sin nombre de campo', () => {
    expect(firstMessage(z.string().max(200), 'a'.repeat(201))).toBe('Máximo 200 caracteres')
    expect(firstMessage(z.string().max(1), 'ab')).toBe('Máximo 1 carácter')
  })

  it('mínimo de caracteres', () => {
    expect(firstMessage(z.string().min(3), 'ab')).toBe('Mínimo 3 caracteres')
  })

  it('email y uuid', () => {
    expect(firstMessage(z.email(), 'no-es-email')).toBe('Email no válido')
    expect(firstMessage(z.uuid(), 'x')).toBe('Identificador no válido')
  })

  it('arrays y números', () => {
    expect(firstMessage(z.array(z.string()).min(1), [])).toBe('Añade al menos uno')
    expect(firstMessage(z.number().max(5), 6)).toBe('Máximo 5')
  })
})
