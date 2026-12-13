import { describe, expect, it } from 'vitest'
import { getWorkTabCount } from './work-order-detail-ui'

describe('getWorkTabCount', () => {
  it('sin servicios o con uno solo no hay contador', () => {
    expect(getWorkTabCount([])).toBe(0)
    expect(getWorkTabCount([{}])).toBe(0)
  })

  it('con 2 o más cuenta todos los servicios, el principal incluido', () => {
    expect(getWorkTabCount([{}, {}])).toBe(2)
    expect(getWorkTabCount([{}, {}, {}])).toBe(3)
  })
})
