// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  blockDraftWrites,
  clearUserDrafts,
  draftKey,
  purgeDraftsOnSignIn,
  purgeExpiredDrafts,
  readDraft,
  unblockDraftWrites,
  writeDraft,
  type DraftScope,
} from '@/shared/forms/form-draft-storage'

const scope: DraftScope = { tenantId: 't1', userId: 'u1', form: 'work-order-create' }
const HOUR = 3_600_000

beforeEach(() => {
  localStorage.clear()
  unblockDraftWrites()
})
afterEach(() => vi.restoreAllMocks())

describe('form-draft-storage (T-0080)', () => {
  it('la clave lleva taller, usuario, formulario y cita', () => {
    expect(draftKey({ ...scope, scopeId: 'a1' })).toBe('gt-draft:v1:t1:u1:work-order-create:a1')
  })

  it('guarda y recupera; no guarda campos con pinta de token', () => {
    writeDraft(scope, 1, { values: { title: 'x', accessToken: 'secreto' } })
    const draft = readDraft(scope, 1)
    expect(draft?.values).toEqual({ title: 'x' })
    expect(localStorage.getItem(draftKey(scope))).not.toContain('secreto')
  })

  it('un borrador de hace 25 h se ignora y se borra', () => {
    const now = Date.now()
    writeDraft(scope, 1, { values: { title: 'x' } }, now - 25 * HOUR)
    expect(readDraft(scope, 1, now)).toBeNull()
    expect(localStorage.getItem(draftKey(scope))).toBeNull()
  })

  it('otro usuario, otro taller u otra versión del esquema no lo ven', () => {
    writeDraft(scope, 1, { values: { title: 'x' } })
    const raw = localStorage.getItem(draftKey(scope))!
    for (const other of [{ ...scope, userId: 'u2' }, { ...scope, tenantId: 't2' }]) {
      localStorage.setItem(draftKey(other), raw)
      expect(readDraft(other, 1)).toBeNull()
    }
    expect(readDraft(scope, 2)).toBeNull()
  })

  it('el JSON corrupto se borra', () => {
    localStorage.setItem(draftKey(scope), '{no es json')
    expect(readDraft(scope, 1)).toBeNull()
    expect(localStorage.getItem(draftKey(scope))).toBeNull()
  })

  it('bloqueado (tras cerrar sesión) no escribe', () => {
    blockDraftWrites()
    expect(writeDraft(scope, 1, { values: { title: 'x' } })).toBe('blocked')
    expect(localStorage.length).toBe(0)
  })

  it('clearUserDrafts borra solo los del usuario', () => {
    writeDraft(scope, 1, { values: { a: 1 } })
    writeDraft({ ...scope, scopeId: 'a1' }, 1, { values: { a: 1 } })
    writeDraft({ ...scope, userId: 'u2' }, 1, { values: { a: 1 } })
    clearUserDrafts('t1', 'u1')
    expect(localStorage.length).toBe(1)
    expect(localStorage.key(0)).toContain(':u2:')
  })

  it('purgeExpiredDrafts quita los caducados', () => {
    const now = Date.now()
    writeDraft(scope, 1, { values: { a: 1 } }, now - 30 * HOUR)
    writeDraft({ ...scope, scopeId: 'b' }, 1, { values: { a: 1 } }, now)
    purgeExpiredDrafts(now)
    expect(localStorage.length).toBe(1)
  })

  it('si setItem lanza no rompe y avisa sin datos', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('modo privado')
    })
    expect(writeDraft(scope, 1, { values: { title: 'secreto' } })).toBe('failed')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secreto')
  })

  it('con la cuota llena guarda sin la firma y lo marca', () => {
    const real = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (value.includes('FIRMA-GRANDE')) throw new DOMException('lleno', 'QuotaExceededError')
      return real.call(this, key, value)
    })
    const result = writeDraft(scope, 1, { values: { title: 'x', sig: 'FIRMA-GRANDE' }, signatureField: 'sig' })
    expect(result).toBe('saved-without-signature')
    const draft = readDraft(scope, 1)
    expect(draft?.values).toEqual({ title: 'x', sig: null })
    expect(draft?.signatureDropped).toBe(true)
  })

  it('al entrar se borran los caducados y los de otros talleres; los de otros usuarios del mismo taller se quedan', () => {
    const now = Date.now()
    const mine = { tenantId: 't1', userId: 'u1', form: 'f' }
    const sameTenant = { tenantId: 't1', userId: 'u2', form: 'f' }
    const otherTenant = { tenantId: 't2', userId: 'u9', form: 'f' }
    const old = { tenantId: 't1', userId: 'u3', form: 'f' }
    writeDraft(mine, 1, { values: { a: 1 } }, now)
    writeDraft(sameTenant, 1, { values: { a: 2 } }, now)
    writeDraft(otherTenant, 1, { values: { a: 3 } }, now)
    writeDraft(old, 1, { values: { a: 4 } }, now - 25 * 60 * 60 * 1000)
    purgeDraftsOnSignIn('t1', now)
    expect(localStorage.getItem(draftKey(mine))).not.toBeNull()
    expect(localStorage.getItem(draftKey(sameTenant))).not.toBeNull()
    expect(localStorage.getItem(draftKey(otherTenant))).toBeNull()
    expect(localStorage.getItem(draftKey(old))).toBeNull()
  })
})
