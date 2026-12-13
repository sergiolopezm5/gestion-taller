// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AddTagMenu, TagChip } from './tag-chip'

vi.mock('@/shared/ui/use-app-alert', () => ({ useAppAlert: () => ({ confirm: vi.fn(), alert: vi.fn() }) }))

describe('TagChip', () => {
  it('control: mismo alto y letra que «Nuevo tag» y los botones sm, en móvil y escritorio', () => {
    render(
      <>
        <TagChip tag="urgente" editable={false} size="control" />
        <AddTagMenu label="Nuevo tag" size="control" onAdd={vi.fn()} />
      </>,
    )
    const chip = screen.getByText('urgente').parentElement!
    const add = screen.getByRole('button', { name: /Nuevo tag/ })
    for (const cls of ['h-11', 'lg:h-[30px]', 'text-xs', 'px-3']) {
      expect(chip).toHaveClass(cls)
      expect(add).toHaveClass(cls)
    }
  })

  it('chip (kanban): se queda pequeño', () => {
    render(<TagChip tag="urgente" editable={false} />)
    expect(screen.getByText('urgente').parentElement).toHaveClass('h-7')
  })
})
