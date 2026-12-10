// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Topbar } from './topbar'

vi.mock('@/features/assistant/hooks/use-assistant', () => ({ useAssistantEnabled: () => false }))
vi.mock('@/shared/ui/install-app', () => ({
  useInstallApp: () => ({ mode: 'none', install: vi.fn(), dialog: null }),
}))
vi.mock('@/shared/ui/app-shell/create-action-button', () => ({ CreateActionButton: () => null }))

afterEach(cleanup)

function renderTopbar(pathname: string) {
  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <Topbar pathname={pathname} token={null} user={null} onOpenMobileMenu={vi.fn()} onLogout={vi.fn()} />
    </MemoryRouter>,
  )
}

describe('Topbar', () => {
  it('en el detalle de una OT, «Volver» se ve también en escritorio', () => {
    renderTopbar('/work-orders/abc')
    const back = screen.getByRole('button', { name: 'Volver' })
    expect(back.className).not.toContain('lg:hidden')
    expect(screen.queryByRole('button', { name: 'Abrir menú' })).toBeNull()
  })

  it('fuera del detalle, «Abrir menú» sigue oculto en escritorio', () => {
    renderTopbar('/workflow')
    const menu = screen.getByRole('button', { name: 'Abrir menú' })
    expect(menu.className).toContain('lg:hidden')
    expect(screen.queryByRole('button', { name: 'Volver' })).toBeNull()
  })
})
