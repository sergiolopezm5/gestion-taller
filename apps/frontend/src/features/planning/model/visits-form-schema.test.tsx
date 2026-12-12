// @vitest-environment jsdom
import { zodResolver } from '@hookform/resolvers/zod'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { describe, expect, it } from 'vitest'
import { newVisit } from '@/features/planning/lib/visits'
import { visitEditorErrors, visitsFormSchema, type VisitsFormValues } from '@/features/planning/model/visits-form-schema'

function Harness({ requireLabel, label, durationMinutes = 60 }: { requireLabel?: boolean; label: string; durationMinutes?: number }) {
  const form = useForm<VisitsFormValues>({
    resolver: zodResolver(visitsFormSchema({ requireLabel })),
    defaultValues: { visits: [newVisit({ key: 'v0', label, durationMinutes })] },
    mode: 'onTouched',
  })
  const visits = useWatch({ control: form.control, name: 'visits' })
  const { errors, labelErrors } = visitEditorErrors(visits, form.formState.errors)
  return (
    <div>
      <Controller control={form.control} name="visits" render={() => <span />} />
      <button type="button" onClick={() => void form.trigger(['visits.0', 'visits.0.label'])}>validar</button>
      <p data-testid="row">{errors.v0}</p>
      <p data-testid="label">{labelErrors.v0}</p>
      <p data-testid="dirty">{String(form.formState.isDirty)}</p>
    </div>
  )
}

describe('visitsFormSchema · validar al salir de la fila (ruta del campo)', () => {
  it('trigger de visits.N y visits.N.label deja el error de la duración en la fila', async () => {
    render(<Harness label="Reparación" durationMinutes={2} />)
    await userEvent.click(screen.getByText('validar'))
    await waitFor(() => expect(screen.getByTestId('row')).toHaveTextContent('La duración mínima es de 5 minutos.'))
  })

  it('trigger deja el error del nombre vacío en su campo', async () => {
    render(<Harness requireLabel label="" />)
    await userEvent.click(screen.getByText('validar'))
    await waitFor(() => expect(screen.getByTestId('label')).toHaveTextContent('Ponle un nombre'))
  })

  it('un nombre de más de 200 caracteres falla con su mensaje', async () => {
    render(<Harness label={'a'.repeat(201)} />)
    await userEvent.click(screen.getByText('validar'))
    await waitFor(() => expect(screen.getByTestId('label')).toHaveTextContent('Máximo 200 caracteres'))
  })
})
