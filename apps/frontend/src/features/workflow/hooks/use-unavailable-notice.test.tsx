// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useUnavailableNotice } from '@/features/workflow/hooks/use-unavailable-notice'

describe('useUnavailableNotice (T-0079)', () => {
  it('con un diálogo abierto (p. ej. «Recibir» al girar el móvil) no avisa; al cerrarlo, sí', () => {
    const onUnavailable = vi.fn()
    const { rerender } = renderHook(
      ({ unavailable, dialogOpen }) => useUnavailableNotice(unavailable, dialogOpen, onUnavailable),
      { initialProps: { unavailable: false, dialogOpen: true } },
    )
    // Girar a móvil deja «Hoy» sin modos mientras «Recibir» sigue abierto.
    rerender({ unavailable: true, dialogOpen: true })
    expect(onUnavailable).not.toHaveBeenCalled()
    rerender({ unavailable: true, dialogOpen: false })
    expect(onUnavailable).toHaveBeenCalledTimes(1)
  })

  it('sin diálogo avisa en cuanto deja de haber modos', () => {
    const onUnavailable = vi.fn()
    renderHook(() => useUnavailableNotice(true, false, onUnavailable))
    expect(onUnavailable).toHaveBeenCalledTimes(1)
  })
})
