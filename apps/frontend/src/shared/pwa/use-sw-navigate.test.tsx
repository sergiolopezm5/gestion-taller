// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { registerOpenForm } from '@/shared/forms/open-forms'
import { useServiceWorkerNavigate } from '@/shared/pwa/use-sw-navigate'

let onNavigate: (url: string) => void = () => undefined
vi.mock('@/shared/pwa/register-sw', () => ({
  listenServiceWorkerNavigate: (cb: (url: string) => void) => {
    onNavigate = cb
    return () => undefined
  },
}))
const navigate = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }))

describe('aviso push con la app abierta (T-0080, D-441)', () => {
  it('guarda los borradores de los formularios abiertos antes de navegar', () => {
    const order: string[] = []
    const off = registerOpenForm({ flush: () => order.push('flush') })
    navigate.mockImplementation(() => order.push('navigate'))
    renderHook(() => useServiceWorkerNavigate())
    onNavigate('/workflow')
    expect(order).toEqual(['flush', 'navigate'])
    expect(navigate).toHaveBeenCalledWith('/workflow')
    off()
  })
})
