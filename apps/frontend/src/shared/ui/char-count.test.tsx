// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CharCount } from './char-count'

describe('CharCount', () => {
  it('enseña N/máx y no se anuncia lejos del límite', () => {
    render(<CharCount id="c" value="" max={200} />)
    const count = document.getElementById('c')!
    expect(count).toHaveTextContent('0/200')
    expect(count).not.toHaveAttribute('aria-live')
    expect(count.className).toContain('text-muted-foreground')
  })

  it('cerca del tope pasa a aviso y se anuncia con aria-live="polite"', () => {
    render(<CharCount id="c" value={'a'.repeat(200)} max={200} />)
    const count = document.getElementById('c')!
    expect(screen.getByText(/200\/200/)).toBeInTheDocument()
    expect(count).toHaveAttribute('aria-live', 'polite')
    expect(count.className).toContain('text-warning')
  })
})
