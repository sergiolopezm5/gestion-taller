import { describe, expect, it } from 'vitest'
import { ENTITY_KINDS, entityAriaLabel, entityEditorTitle, entityKindInfo, entityValue } from './entity-kinds'

const ALL_KINDS = [
  'PLATE',
  'WORK_ORDER',
  'JOB',
  'DURATION',
  'RATE',
  'NOTE',
  'MATERIAL',
  'QUANTITY',
  'PERSON',
  'PHONE',
  'DAY',
  'TIME',
  'MECHANIC',
  'APPOINTMENT',
  'STATUS',
] as const

describe('ENTITY_KINDS', () => {
  it('cubre los 15 tipos, cada uno con icono y etiqueta', () => {
    expect(Object.keys(ENTITY_KINDS).sort()).toEqual([...ALL_KINDS].sort())
    for (const kind of ALL_KINDS) {
      expect(ENTITY_KINDS[kind].icon).toBeTruthy()
      expect(ENTITY_KINDS[kind].label.length).toBeGreaterThan(2)
    }
  })

  it('NOTE y RATE son neutros; el resto usa un color del 1 al 8', () => {
    expect(ENTITY_KINDS.NOTE.tone).toBe('neutral')
    expect(ENTITY_KINDS.RATE.tone).toBe('neutral')
    for (const kind of ALL_KINDS.filter((k) => k !== 'NOTE' && k !== 'RATE')) {
      expect(ENTITY_KINDS[kind].tone).toBeGreaterThanOrEqual(1)
      expect(ENTITY_KINDS[kind].tone).toBeLessThanOrEqual(8)
    }
  })

  it('un tipo desconocido sale neutro en lugar de romper', () => {
    expect(entityKindInfo('OTRO').tone).toBe('neutral')
  })
})

describe('entityAriaLabel', () => {
  it('dice tipo, valor y cómo editarlo', () => {
    expect(entityAriaLabel({ kind: 'PLATE', label: '7958 BDD', status: 'OK' })).toBe('Matrícula: 7958 BDD. Pulsa para editar.')
  })

  it('un dato que falta pide elegirlo', () => {
    expect(entityAriaLabel({ kind: 'MATERIAL', label: null, status: 'DOUBT' })).toBe('Material: falta elegirlo. Pulsa para elegir.')
  })

  it('incluye «editado» o «deducido», salvo en una fila vacía', () => {
    expect(entityAriaLabel({ kind: 'TIME', label: '09:30', status: 'OK', edited: true, source: 'SAID' })).toBe('Hora: 09:30. Editado. Pulsa para editar.')
    expect(entityAriaLabel({ kind: 'MECHANIC', label: 'Marcos', status: 'OK', source: 'INFERRED' })).toBe('Mecánico: Marcos. Deducido. Pulsa para editar.')
    expect(entityAriaLabel({ kind: 'NOTE', label: 'Añadir nota', status: 'OK', source: 'INFERRED', empty: true })).toBe('Nota: Añadir nota. Pulsa para editar.')
  })

  it('avisa si hay un aviso y no invita a editar en solo lectura', () => {
    expect(entityAriaLabel({ kind: 'DAY', label: 'lunes', status: 'WARNING' }, false)).toBe('Día: lunes. Tiene un aviso.')
  })
})

describe('entityValue', () => {
  it('sin valor sale «Sin indicar»', () => {
    expect(entityValue({ label: null })).toBe('Sin indicar')
  })
})

describe('entityEditorTitle', () => {
  it('día y hora comparten título; los trabajos de una lista, también', () => {
    expect(entityEditorTitle({ id: 'a.day', kind: 'DAY' })).toBe('Día y hora')
    expect(entityEditorTitle({ id: 'a.time', kind: 'TIME' })).toBe('Día y hora')
    expect(entityEditorTitle({ id: 'a.jobs.0.minutes', kind: 'DURATION' })).toBe('Trabajos')
    expect(entityEditorTitle({ id: 'a.jobs', kind: 'JOB' })).toBe('Trabajos')
    expect(entityEditorTitle({ id: 'a.minutes', kind: 'DURATION' })).toBe('Duración')
  })
})
