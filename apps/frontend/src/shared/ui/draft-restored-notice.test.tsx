// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DraftRestoredNotice, type DraftModalState } from '@/shared/ui/draft-restored-notice'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const base = (extra: Partial<DraftModalState>): DraftModalState => ({
  restoredAt: Date.now(),
  signatureDropped: false,
  flush: vi.fn(),
  clear: vi.fn(),
  onStartOver: vi.fn(),
  ...extra,
})
const show = (d: DraftModalState) =>
  render(
    <AppAlertProvider>
      <DraftRestoredNotice draft={d} />
    </AppAlertProvider>,
  )

describe('aviso de borrador recuperado (T-0080, D-442)', () => {
  it('si la firma no cupo, pide volver a firmar', () => {
    show(base({ signatureDropped: true }))
    expect(screen.getByText(/vuelve a firmar/)).toBeInTheDocument()
  })
  it('con la firma guardada no lo pide', () => {
    show(base({}))
    expect(screen.queryByText(/vuelve a firmar/)).not.toBeInTheDocument()
  })
  it('sin borrador recuperado no pinta nada', () => {
    show(base({ restoredAt: null }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
