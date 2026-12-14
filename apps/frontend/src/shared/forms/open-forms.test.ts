import { describe, expect, it, vi } from 'vitest'
import { allHaveDrafts, flushAllDrafts, hasOpenDirtyForms, registerOpenForm } from '@/shared/forms/open-forms'

describe('open-forms (T-0080)', () => {
  it('registra, consulta, guarda todos y se da de baja', () => {
    expect(hasOpenDirtyForms()).toBe(false)
    const flush = vi.fn()
    const off = registerOpenForm({ flush })
    expect(hasOpenDirtyForms()).toBe(true)
    expect(allHaveDrafts()).toBe(true)
    flushAllDrafts()
    expect(flush).toHaveBeenCalledTimes(1)
    const offPlain = registerOpenForm({})
    expect(allHaveDrafts()).toBe(false)
    offPlain()
    off()
    expect(hasOpenDirtyForms()).toBe(false)
  })

  it('un flush que falla no impide guardar los demás', () => {
    const ok = vi.fn()
    const offs = [
      registerOpenForm({ flush: () => { throw new Error('x') } }),
      registerOpenForm({ flush: ok }),
    ]
    flushAllDrafts()
    expect(ok).toHaveBeenCalled()
    offs.forEach((off) => off())
  })
})
