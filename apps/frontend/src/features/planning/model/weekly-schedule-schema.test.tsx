// @vitest-environment jsdom
import { zodResolver } from '@hookform/resolvers/zod'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { emptyWeeklySchedule } from '@/features/planning/lib/weekly-schedule'
import type { WeeklySchedule } from '@/features/planning/model/types'
import {
  addWeeklyScheduleIssues,
  scheduleDayFieldPaths,
  scheduleErrorKey,
  weeklyScheduleEditorErrors,
  weeklyScheduleIssues,
} from '@/features/planning/model/weekly-schedule-schema'

function schedule(partial: Record<string, Array<{ start: string; end: string }>>): WeeklySchedule {
  return { ...emptyWeeklySchedule(), ...partial }
}

describe('weeklyScheduleIssues', () => {
  it('horario válido o vacío: sin errores', () => {
    expect(weeklyScheduleIssues(emptyWeeklySchedule())).toEqual([])
    expect(weeklyScheduleIssues(schedule({ '1': [{ start: '08:00', end: '13:00' }, { start: '15:00', end: '18:00' }] }))).toEqual([])
    // tramos pegados (fin = inicio siguiente) no se solapan
    expect(weeklyScheduleIssues(schedule({ '1': [{ start: '08:00', end: '13:00' }, { start: '13:00', end: '18:00' }] }))).toEqual([])
  })

  it('hora vacía: error en su campo (inicio o fin) y no se evalúa el solape', () => {
    const issues = weeklyScheduleIssues(schedule({ '2': [{ start: '', end: '13:00' }, { start: '10:00', end: '' }] }))
    expect(issues).toEqual([
      { day: '2', index: 0, field: 'start', message: 'Pon la hora de inicio' },
      { day: '2', index: 1, field: 'end', message: 'Pon la hora de fin' },
    ])
  })

  it('fin igual o anterior al inicio: error en `end`', () => {
    const issues = weeklyScheduleIssues(schedule({ '3': [{ start: '10:00', end: '10:00' }, { start: '15:00', end: '14:00' }] }))
    expect(issues.map((i) => [i.index, i.field])).toEqual([
      [0, 'end'],
      [1, 'end'],
    ])
    expect(issues[0].message).toBe('La hora de fin debe ser posterior a la de inicio')
  })

  it('solape: el error cae en `start` del tramo que empieza dentro de otro, con su índice original (sin ordenar)', () => {
    // Pintados: 0 = 14:00-18:00, 1 = 08:00-15:00. Ordenado por hora el 1 va primero y el 0 empieza dentro.
    const issues = weeklyScheduleIssues(schedule({ '4': [{ start: '14:00', end: '18:00' }, { start: '08:00', end: '15:00' }] }))
    expect(issues).toEqual([{ day: '4', index: 0, field: 'start', message: 'Se solapa con otro tramo' }])
  })

  it('tres tramos: solo se marca el que se solapa', () => {
    const issues = weeklyScheduleIssues(
      schedule({ '5': [{ start: '16:00', end: '18:00' }, { start: '08:00', end: '12:00' }, { start: '11:00', end: '13:00' }] }),
    )
    expect(issues).toEqual([{ day: '5', index: 2, field: 'start', message: 'Se solapa con otro tramo' }])
  })

  it('los errores de un día no contaminan a otro', () => {
    const issues = weeklyScheduleIssues(
      schedule({ '1': [{ start: '10:00', end: '09:00' }], '2': [{ start: '08:00', end: '12:00' }] }),
    )
    expect(issues.every((i) => i.day === '1')).toBe(true)
  })
})

describe('addWeeklyScheduleIssues y weeklyScheduleEditorErrors (ruta de RHF)', () => {
  const formSchema = z
    .object({ weeklySchedule: z.custom<WeeklySchedule>() })
    .superRefine((values, ctx) => addWeeklyScheduleIssues(ctx, values.weeklySchedule))

  function Harness({ value }: { value: WeeklySchedule }) {
    const form = useForm<{ weeklySchedule: WeeklySchedule }>({
      resolver: zodResolver(formSchema),
      defaultValues: { weeklySchedule: value },
    })
    const mapped = weeklyScheduleEditorErrors(form.formState.errors.weeklySchedule)
    return (
      <div>
        <button type="button" onClick={() => void form.trigger()}>
          validar
        </button>
        <button type="button" onClick={() => void form.trigger(scheduleDayFieldPaths(form.getValues('weeklySchedule'), '4') as never)}>
          validar-jueves
        </button>
        <pre data-testid="out">{JSON.stringify(mapped)}</pre>
      </div>
    )
  }

  const overlapping = schedule({
    '1': [{ start: '10:00', end: '09:00' }],
    '4': [{ start: '14:00', end: '18:00' }, { start: '08:00', end: '15:00' }],
  })

  it('la ruta weeklySchedule.<día>.<tramo>.<campo> se convierte en el mapa del editor', async () => {
    render(<Harness value={overlapping} />)
    await userEvent.click(screen.getByText('validar'))
    await waitFor(() => {
      const out = JSON.parse(screen.getByTestId('out').textContent ?? '{}')
      expect(out[scheduleErrorKey('1', 0, 'end')]).toBe('La hora de fin debe ser posterior a la de inicio')
      expect(out[scheduleErrorKey('4', 0, 'start')]).toBe('Se solapa con otro tramo')
      expect(Object.keys(out)).toHaveLength(2)
    })
  })

  it('weeklyScheduleEditorErrors ignora entradas vacías o no objeto', () => {
    expect(weeklyScheduleEditorErrors(undefined)).toEqual({})
    expect(weeklyScheduleEditorErrors('x' as never)).toEqual({})
    expect(weeklyScheduleEditorErrors({ '1': { 0: undefined, x: { start: { message: 'no' } } } } as never)).toEqual({})
  })

  it('scheduleDayFieldPaths: inicio y fin de cada tramo del día; día cerrado o desconocido, vacío', () => {
    const s = schedule({ '4': [{ start: '08:00', end: '12:00' }, { start: '13:00', end: '17:00' }] })
    expect(scheduleDayFieldPaths(s, '4')).toEqual([
      'weeklySchedule.4.0.start',
      'weeklySchedule.4.0.end',
      'weeklySchedule.4.1.start',
      'weeklySchedule.4.1.end',
    ])
    expect(scheduleDayFieldPaths(s, '1')).toEqual([])
    expect(scheduleDayFieldPaths(s, '9')).toEqual([])
    expect(scheduleDayFieldPaths(s, '4', 'x')[0]).toBe('x.4.0.start')
  })

  it('validar solo los campos del jueves deja el error del jueves y no el del lunes', async () => {
    render(<Harness value={overlapping} />)
    await userEvent.click(screen.getByText('validar-jueves'))
    await waitFor(() => {
      const out = JSON.parse(screen.getByTestId('out').textContent ?? '{}')
      expect(out[scheduleErrorKey('4', 0, 'start')]).toBe('Se solapa con otro tramo')
      expect(out[scheduleErrorKey('1', 0, 'end')]).toBeUndefined()
    })
  })
})
