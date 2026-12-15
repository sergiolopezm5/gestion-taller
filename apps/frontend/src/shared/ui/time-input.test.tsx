// @vitest-environment jsdom
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TimeInput } from './time-input'

function Harness({ initial, onChange }: { initial: string; onChange?: (value: string) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <TimeInput
      value={value}
      label="Hora de la visita 1"
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
    />
  )
}

describe('TimeInput', () => {
  it('sin hora no ofrece borrar', () => {
    render(<Harness initial="" />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('con hora, el botón la borra (onChange con cadena vacía) y desaparece', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial="10:00" onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Borrar hora de la visita 1' }))
    expect(onChange).toHaveBeenCalledWith('')
    expect(screen.getByLabelText('Hora de la visita 1')).toHaveValue('')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('deshabilitado no ofrece borrar', () => {
    render(<TimeInput value="10:00" disabled onChange={() => {}} label="Hora" />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('TimeInput: placeholder en iOS (T-0078)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('en iOS y vacío pinta «--:--»; con hora no', () => {
    vi.stubGlobal('CSS', { supports: () => true })
    const { rerender } = render(<TimeInput value="" onChange={() => {}} label="Hora" />)
    expect(screen.getByTestId('picker-placeholder')).toHaveTextContent('--:--')
    rerender(<TimeInput value="10:00" onChange={() => {}} label="Hora" />)
    expect(screen.queryByTestId('picker-placeholder')).not.toBeInTheDocument()
  })

  it('fuera de iOS no se duplica el placeholder nativo', () => {
    vi.stubGlobal('CSS', { supports: () => false })
    render(<TimeInput value="" onChange={() => {}} label="Hora" />)
    expect(screen.queryByTestId('picker-placeholder')).not.toBeInTheDocument()
  })
})
