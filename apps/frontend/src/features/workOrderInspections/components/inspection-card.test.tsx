// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { WorkOrderReadOnlyContext } from '@/features/workOrders/model/work-order-read-only-context'
import type { WorkOrderInspection } from '@/features/workOrderInspections/model/types'
import { InspectionCard } from './inspection-card'

const inspection = {
  id: 'i1',
  nameSnapshot: 'Revisión pre-ITV',
  descriptionSnapshot: null,
  status: 'IN_PROGRESS',
  note: 'Nota visible',
  internalNote: null,
  completedAt: null,
  completedBy: null,
  linkedServices: [],
  totalItems: 1,
  missingCount: 1,
  counts: { OK: 0, ATTENTION: 0, URGENT: 0, NOT_INSPECTED: 0, NOT_APPLICABLE: 0 },
  sections: [
    {
      id: 's1',
      titleSnapshot: 'Frenos',
      descriptionSnapshot: null,
      position: 0,
      items: [
        {
          id: 'it1',
          titleSnapshot: 'Pastillas',
          descriptionSnapshot: null,
          position: 0,
          rating: null,
          note: null,
          internalNote: null,
          completedBy: null,
        },
      ],
    },
  ],
} as unknown as WorkOrderInspection

function renderCard(readOnly: boolean) {
  const client = new QueryClient()
  return render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <WorkOrderReadOnlyContext.Provider value={readOnly}>
          <InspectionCard workOrderId="wo1" inspection={inspection} />
        </WorkOrderReadOnlyContext.Provider>
      </AppAlertProvider>
    </QueryClientProvider>,
  )
}

describe('InspectionCard', () => {
  it('editable: tiene menú de acciones y notas editables', () => {
    renderCard(false)
    expect(screen.getByRole('button', { name: 'Acciones de inspección' })).toBeInTheDocument()
    expect(screen.getAllByRole('textbox').length).toBeGreaterThan(0)
  })

  it('facturada: sin menú, sin campos editables y con la nota como texto', () => {
    renderCard(true)
    expect(screen.queryByRole('button', { name: 'Acciones de inspección' })).toBeNull()
    expect(screen.getAllByText('Nota visible').length).toBeGreaterThan(0)
    for (const field of screen.queryAllByRole('textbox')) expect(field).toBeDisabled()
    expect(screen.queryByText(/Añadir nota/)).toBeNull()
  })
})
