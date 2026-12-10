// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { CollapsibleSection } from './collapsible-section'

describe('CollapsibleSection', () => {
  it('arranca plegada, se despliega y se recoge', async () => {
    const user = userEvent.setup()
    render(
      <CollapsibleSection title="Cliente">
        <p>Contenido</p>
      </CollapsibleSection>,
    )

    const header = screen.getByRole('button', { name: /Cliente/ })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Contenido')).not.toBeInTheDocument()

    const controls = header.getAttribute('aria-controls')
    expect(controls).toBeTruthy()
    expect(document.getElementById(controls!)).toBeInTheDocument()

    await user.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Contenido')).toBeInTheDocument()

    await user.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Contenido')).not.toBeInTheDocument()
  })

  it('respeta defaultOpen', () => {
    render(
      <CollapsibleSection title="Notas" defaultOpen>
        <p>Contenido</p>
      </CollapsibleSection>,
    )
    expect(screen.getByRole('button', { name: /Notas/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Contenido')).toBeInTheDocument()
  })

  it('muestra el aviso en la cabecera plegada y pinta el icono en amarillo', () => {
    render(
      <CollapsibleSection title="Vehículo" icon={<svg data-testid="icon" />} warning="Falta marca y VIN">
        <p>Contenido</p>
      </CollapsibleSection>,
    )
    const header = screen.getByRole('button', { name: /Vehículo.*Falta marca y VIN/ })
    expect(header).toHaveAttribute('title', 'Falta marca y VIN')
    expect(screen.getByTestId('icon').parentElement).toHaveClass('text-warning')
  })

  it('sin aviso, el icono va en gris y enseña la descripción', () => {
    render(
      <CollapsibleSection title="Orden" icon={<svg data-testid="icon" />} description="RO26-000001">
        <p>Contenido</p>
      </CollapsibleSection>,
    )
    expect(screen.getByText('RO26-000001')).toBeInTheDocument()
    expect(screen.getByTestId('icon').parentElement).toHaveClass('text-muted-foreground')
  })
})
