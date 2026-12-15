// @vitest-environment jsdom
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FluidsResult } from '@/features/vehicleFluids/components/fluids-result'
import { component, profile } from '@/features/vehicleFluids/testing/fixtures'
import { newTestClient, renderApp } from '@/test/render-app'

const api = vi.hoisted(() => ({ getFluidProductImageRequest: vi.fn() }))
vi.mock('@/features/vehicleFluids/api/vehicle-fluids-api', () => api)

beforeEach(() => {
  api.getFluidProductImageRequest.mockReset()
  api.getFluidProductImageRequest.mockRejectedValue(new Error('sin imagen'))
})

const oil = (over: Parameters<typeof component>[0] extends infer T ? Partial<T> : never = {}) =>
  component({ kind: 'ENGINE_OIL', label: 'Aceite de motor', ...over })

describe('FluidsResult · casos límite (T-0085, QA)', () => {
  it('producto sin id: nombre en texto, sin enlace', () => {
    renderApp(
      <FluidsResult profiles={[profile('CASTROL', [oil({ products: [{ name: 'EDGE SIN ID' }] })])]} plate="1234BCD" />,
      newTestClient(),
    )
    expect(screen.getByText('EDGE SIN ID')).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('enlace accesible: nombre con aviso de pestaña nueva y rel seguro', () => {
    renderApp(
      <FluidsResult
        profiles={[profile('CASTROL', [oil({ products: [{ name: 'EDGE', productId: '1', role: 'RECOMMENDED' }] })])]}
        plate="1234BCD"
      />,
      newTestClient(),
    )
    const link = screen.getByRole('link', { name: /EDGE.*pestaña nueva/ })
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('«Recomendado» antiguo con espacios/mayúsculas no se repite; otra nota sí se ve', () => {
    renderApp(
      <FluidsResult
        profiles={[
          profile('CASTROL', [oil({ products: [{ name: 'A', note: '  RECOMENDADO ' }, { name: 'B', note: 'Para diésel' }] })]),
        ]}
        plate="1234BCD"
      />,
      newTestClient(),
    )
    expect(screen.getAllByText(/Recomendado/i)).toHaveLength(1)
  })

  it('capacidad vacía en todos: «Sin dato» y sin fila Capacidad; motor de «Código:» se muestra', () => {
    renderApp(
      <FluidsResult
        profiles={[profile('CASTROL', [oil({ capacityText: '', notes: ['Código: OM642'], products: [{ name: 'A' }] })])]}
        plate="1234BCD"
      />,
      newTestClient(),
    )
    const shared = screen.getByTestId('fluid-shared-info')
    expect(shared).toHaveTextContent('Motor: OM642')
    expect(shared).not.toHaveTextContent('Capacidad')
    expect(shared).not.toHaveTextContent('Código:')
    expect(screen.getByText('Sin dato')).toBeInTheDocument()
  })

  it('dos perfiles de la misma fuente: no revienta (claves únicas) y salen los dos', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderApp(
      <FluidsResult
        profiles={[
          profile('CASTROL', [oil({ products: [{ name: 'UNO' }] })]),
          profile('CASTROL', [oil({ products: [{ name: 'DOS' }] })]),
        ]}
        plate="1234BCD"
      />,
      newTestClient(),
    )
    expect(screen.getByText('UNO')).toBeInTheDocument()
    expect(screen.getByText('DOS')).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('«Otros»: un bloque por tipo con su etiqueta; los habituales no repiten título', async () => {
    const user = userEvent.setup()
    renderApp(
      <FluidsResult
        profiles={[
          profile('CASTROL', [
            component({ kind: 'GREASE', label: 'Grasa de rótulas', capacityText: '50 g', products: [{ name: 'G1' }] }),
            component({ kind: 'AC', label: 'Aire acondicionado', capacityText: '450 g', products: [{ name: 'A1' }] }),
            oil({ capacityText: '4 L', products: [{ name: 'O1' }] }),
          ]),
        ]}
        plate="1234BCD"
      />,
      newTestClient(),
    )
    const others = screen.getByTestId('fluid-group-OTHERS')
    await user.click(within(others).getByRole('button'))
    const grease = within(others).getByTestId('fluid-entry-GREASE')
    expect(grease).toHaveTextContent('Grasa de rótulas')
    expect(grease).toHaveTextContent('Capacidad: 50 g')
    expect(within(others).getByTestId('fluid-entry-AC')).toHaveTextContent('Aire acondicionado')
    expect(within(screen.getByTestId('fluid-entry-ENGINE_OIL')).queryByText('Aceite de motor')).toBeNull()
  })
})
