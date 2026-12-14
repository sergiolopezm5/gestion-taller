// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

// T-0070: en iOS, enfocar un <select> al abrir lo despliega solo (y un <input> abre el teclado).
function Harness({ initialFocus }: { initialFocus?: 'content' | 'first' }) {
  return (
    <Sheet>
      <SheetTrigger>Abrir</SheetTrigger>
      <SheetContent initialFocus={initialFocus}>
        <SheetTitle>Detalle</SheetTitle>
        <SheetDescription>Datos</SheetDescription>
        <select aria-label="Mecánico">
          <option value="">Sin asignar</option>
        </select>
      </SheetContent>
    </Sheet>
  )
}

describe('SheetContent: foco al abrir', () => {
  it('por defecto enfoca el propio panel, no el primer campo', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(document.activeElement).toBe(dialog))
    expect(screen.getByLabelText('Mecánico')).not.toHaveFocus()
  })

  it("con initialFocus='first' enfoca el primer campo", async () => {
    const user = userEvent.setup()
    render(<Harness initialFocus="first" />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await waitFor(() => expect(screen.getByLabelText('Mecánico')).toHaveFocus())
  })

  it('al cerrar, el foco vuelve a quien lo abrió', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Abrir' })
    await user.click(trigger)
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(trigger).toHaveFocus()
  })
})
