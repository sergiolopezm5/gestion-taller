// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { WeeklyScheduleEditor } from '@/features/planning/components/weekly-schedule-editor'
import { emptyWeeklySchedule } from '@/features/planning/lib/weekly-schedule'
import type { WeeklySchedule } from '@/features/planning/model/types'

const initial: WeeklySchedule = {
  ...emptyWeeklySchedule(),
  '1': [{ start: '14:00', end: '18:00' }, { start: '08:00', end: '15:00' }],
  '2': [{ start: '08:00', end: '12:00' }],
}

function Controlled(props: Partial<React.ComponentProps<typeof WeeklyScheduleEditor>>) {
  const [value, setValue] = useState(initial)
  return <WeeklyScheduleEditor value={value} onChange={setValue} {...props} />
}

describe('WeeklyScheduleEditor con errors', () => {
  it('marca aria-invalid solo en el campo que falla y pinta el mensaje en su día', () => {
    render(<Controlled errors={{ '1.0.start': 'Se solapa con otro tramo' }} />)
    const start = screen.getByLabelText('Lunes tramo 1 inicio')
    expect(start).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Lunes tramo 1 fin')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByLabelText('Lunes tramo 2 inicio')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByLabelText('Martes tramo 1 inicio')).not.toHaveAttribute('aria-invalid')
    const message = screen.getByText('Tramo 1: Se solapa con otro tramo')
    expect(message).toHaveAttribute('id', 'weekly-schedule-1-error')
    expect(start).toHaveAttribute('aria-describedby', 'weekly-schedule-1-error')
    expect(screen.getAllByText(/Se solapa/)).toHaveLength(1)
  })

  it('idPrefix evita ids duplicados entre editores', () => {
    render(<Controlled idPrefix="user-planning" errors={{ '2.0.end': 'Pon la hora de fin' }} />)
    expect(screen.getByText('Tramo 1: Pon la hora de fin')).toHaveAttribute('id', 'user-planning-2-error')
  })

  it('un mismo mensaje repetido en inicio y fin del tramo se muestra una vez', () => {
    render(<Controlled errors={{ '2.0.start': 'Mal', '2.0.end': 'Mal' }} />)
    expect(screen.getAllByText('Tramo 1: Mal')).toHaveLength(1)
  })

  it('onDayBlur avisa con el día al salir de un campo de hora', async () => {
    const onDayBlur = vi.fn()
    const user = userEvent.setup()
    render(<Controlled onDayBlur={onDayBlur} />)
    await user.click(screen.getByLabelText('Martes tramo 1 fin'))
    await user.tab()
    expect(onDayBlur).toHaveBeenCalledWith('2')
  })

  it('sin errors ni onDayBlur se comporta como antes: sin aria-invalid ni mensajes y editable', async () => {
    const user = userEvent.setup()
    render(<Controlled />)
    expect(document.querySelector('[aria-invalid]')).toBeNull()
    expect(document.querySelector('p[id$="-error"]')).toBeNull()
    const end = screen.getByLabelText('Martes tramo 1 fin')
    await user.click(end)
    await user.tab()
    await user.click(screen.getAllByRole('switch')[2])
    expect(screen.getByLabelText('Miércoles tramo 1 inicio')).toHaveValue('08:00')
  })
})
