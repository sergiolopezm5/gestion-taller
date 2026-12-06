import { describe, expect, it } from 'vitest'
import { firstPendingEntity, groupEntities, sortEntities } from './entity-groups'
import type { DraftAction, DraftEntity } from '@/features/assistant/model/types'

const ent = (id: string, start: number | null, over: Partial<DraftEntity> = {}): DraftEntity => ({
  id,
  kind: 'JOB',
  field: null,
  start,
  end: start === null ? null : start + 3,
  source: start === null ? 'INFERRED' : 'SAID',
  label: 'x',
  status: 'OK',
  edited: false,
  ...over,
})
const act = (key: string, entities: DraftEntity[], over: Partial<DraftAction> = {}) =>
  ({ key, type: 'ADD_LABOR', status: 'READY', entities, doubts: [], warnings: [], resolved: {}, ...over }) as unknown as DraftAction

describe('sortEntities', () => {
  it('lo dicho por posición y después lo deducido en su orden', () => {
    const sorted = sortEntities([ent('i1', null), ent('s2', 20), ent('i2', null), ent('s1', 5)])
    expect(sorted.map((e) => e.id)).toEqual(['s1', 's2', 'i1', 'i2'])
  })
})

describe('groupEntities', () => {
  it('en solo lectura no salen las filas vacías que nadie puede rellenar', () => {
    const action = act('a', [ent('a.job', 1)], { status: 'PENDING_APPROVAL' })
    const editable = groupEntities([action])[0].entities
    expect(editable.some((e) => e.empty)).toBe(true)
    const readOnly = groupEntities([action], true)[0].entities
    expect(readOnly.some((e) => e.empty)).toBe(false)
    expect(readOnly.map((e) => e.id)).toContain('a.job')
  })

  it('con una sola acción no hay cabecera', () => {
    const groups = groupEntities([act('a', [ent('a.x', 1)])])
    expect(groups).toHaveLength(1)
    expect(groups[0].title).toBeNull()
  })

  it('con varias acciones cada grupo lleva el nombre de su acción', () => {
    const groups = groupEntities([act('a', [ent('a.x', 1)]), act('b', [ent('b.x', 2)], { type: 'ADD_MATERIAL' })])
    expect(groups.map((g) => g.title)).toEqual(['Apuntar mano de obra', 'Añadir material'])
  })

  it('las bloqueadas y las sin datos no cuentan para la cabecera', () => {
    const groups = groupEntities([act('a', [ent('a.x', 1)]), act('b', [ent('b.x', 2)], { status: 'BLOCKED' }), act('c', [], { type: 'OTRA' })])
    expect(groups).toHaveLength(1)
    expect(groups[0].title).toBeNull()
  })

  it('una acción sin `entities` monta sus datos con los del catálogo', () => {
    const action = act('a', [], { type: 'CLOCK_STOP', resolved: { workOrderLabel: 'OT-1' } })
    expect(groupEntities([action])[0].entities[0].source).toBe('INFERRED')
  })
})

describe('firstPendingEntity', () => {
  it('prefiere la primera duda; sin dudas, el primer aviso; sin nada, null', () => {
    const doubt = ent('a.d', null, { status: 'DOUBT' })
    const warn = ent('a.w', 1, { status: 'WARNING' })
    expect(firstPendingEntity(groupEntities([act('a', [warn, doubt])]))?.id).toBe('a.d')
    expect(firstPendingEntity(groupEntities([act('a', [warn, ent('a.o', 9)])]))?.id).toBe('a.w')
    expect(firstPendingEntity(groupEntities([act('a', [ent('a.o', 9)], { type: 'CLOCK_STOP' })]))).toBeNull()
  })

  it('ignora un dato sin editor (fichaje que se para) aunque tenga aviso', () => {
    const warn = ent('a.w', null, { status: 'WARNING', kind: 'WORK_ORDER' })
    const stop = act('a', [warn], { type: 'CLOCK_STOP' })
    expect(firstPendingEntity(groupEntities([stop]))).toBeNull()
    const other = ent('b.d', null, { status: 'DOUBT', kind: 'JOB' })
    expect(firstPendingEntity(groupEntities([stop, act('b', [other])]))?.id).toBe('b.d')
  })

  it('ignora las acciones que ya no se pueden editar', () => {
    const doubt = ent('a.d', null, { status: 'DOUBT' })
    expect(firstPendingEntity(groupEntities([act('a', [doubt], { status: 'APPLIED' })]))).toBeNull()
  })
})
