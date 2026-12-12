import { describe, expect, it } from 'vitest'
import { findMovedIndexes } from '@/features/supplierInvoices/model/reorder'

describe('findMovedIndexes', () => {
  it('sin cambios o con distinta longitud: null', () => {
    expect(findMovedIndexes(['a', 'b', 'c'], ['a', 'b', 'c'])).toBeNull()
    expect(findMovedIndexes(['a', 'b'], ['a'])).toBeNull()
    expect(findMovedIndexes([], [])).toBeNull()
  })

  it('mover hacia delante y hacia atrás', () => {
    expect(findMovedIndexes(['a', 'b', 'c', 'd'], ['b', 'c', 'a', 'd'])).toEqual({ from: 0, to: 2 })
    expect(findMovedIndexes(['a', 'b', 'c', 'd'], ['a', 'd', 'b', 'c'])).toEqual({ from: 3, to: 1 })
  })

  it('intercambio de dos contiguas', () => {
    expect(findMovedIndexes(['a', 'b', 'c'], ['b', 'a', 'c'])).toEqual({ from: 0, to: 1 })
  })

  it('un orden que no es un solo movimiento (permutación libre): null', () => {
    expect(findMovedIndexes(['a', 'b', 'c', 'd'], ['d', 'c', 'b', 'a'])).toBeNull()
  })

  it('ids que no existen: null y sin lanzar', () => {
    expect(findMovedIndexes(['a', 'b'], ['x', 'y'])).toBeNull()
  })

  it('el resultado aplicado reproduce el nuevo orden', () => {
    const oldIds = ['a', 'b', 'c', 'd', 'e']
    for (const newIds of [['e', 'a', 'b', 'c', 'd'], ['b', 'c', 'd', 'e', 'a'], ['a', 'c', 'b', 'd', 'e']]) {
      const moved = findMovedIndexes(oldIds, newIds)!
      const next = [...oldIds]
      next.splice(moved.to, 0, ...next.splice(moved.from, 1))
      expect(next).toEqual(newIds)
    }
  })
})
