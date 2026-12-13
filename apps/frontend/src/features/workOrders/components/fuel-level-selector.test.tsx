// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FuelLevelSelector } from './fuel-level-selector'

describe('FuelLevelSelector', () => {
  it('los tramos llenos van en amarillo y el primero en rojo; los vacíos, neutros', () => {
    render(<FuelLevelSelector value={50} onChange={vi.fn()} />)
    const first = screen.getByRole('button', { name: 'Combustible 13%' })
    const filled = screen.getByRole('button', { name: 'Combustible 50%' })
    const empty = screen.getByRole('button', { name: 'Combustible 63%' })
    expect(first.className).toContain('bg-destructive/15')
    expect(filled.className).toContain('bg-warning/20')
    expect(empty.className).toContain('bg-muted')
    expect(empty.className).not.toContain('bg-warning/20')
  })

  it('sin valor no hay ningún tramo lleno', () => {
    render(<FuelLevelSelector value={null} onChange={vi.fn()} />)
    for (const button of screen.getAllByRole('button')) {
      expect(button.className).not.toContain('bg-warning/20')
      expect(button.className).not.toContain('bg-destructive/15')
    }
  })
})
