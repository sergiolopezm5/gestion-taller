// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DateInput } from './date-input'

describe('DateInput', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('en iOS y vacío pinta «dd/mm/aaaa»; con valor no', () => {
    vi.stubGlobal('CSS', { supports: () => true })
    const { rerender } = render(<DateInput value="" onChange={() => {}} aria-label="Día" />)
    expect(screen.getByTestId('picker-placeholder')).toHaveTextContent('dd/mm/aaaa')
    rerender(<DateInput value="2026-12-14" onChange={() => {}} aria-label="Día" />)
    expect(screen.queryByTestId('picker-placeholder')).not.toBeInTheDocument()
  })

  it('fuera de iOS no se duplica el placeholder nativo', () => {
    vi.stubGlobal('CSS', { supports: () => false })
    render(<DateInput value="" onChange={() => {}} aria-label="Día" />)
    expect(screen.queryByTestId('picker-placeholder')).not.toBeInTheDocument()
  })

  it('el campo sigue siendo un input de fecha', () => {
    render(<DateInput value="2026-12-14" onChange={() => {}} aria-label="Día" />)
    expect(screen.getByLabelText('Día')).toHaveAttribute('type', 'date')
  })
})
