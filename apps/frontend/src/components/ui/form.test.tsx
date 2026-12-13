// @vitest-environment jsdom
import { zodResolver } from '@hookform/resolvers/zod'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { Input } from '@/components/ui/input'

const schema = z.object({ name: z.string().min(1), bio: z.string().max(10) })

function Harness({ onForm, max = 5 }: { onForm?: (form: ReturnType<typeof useForm<z.infer<typeof schema>>>) => void; max?: number }) {
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', bio: '' },
    mode: 'onTouched',
  })
  onForm?.(form)
  return (
    <Form {...form}>
      <form noValidate>
        <TextFormField name="name" label="Nombre" required max={max} description="Como en el DNI" />
        <TextFormField name="bio" label="Bio" multiline />
      </form>
    </Form>
  )
}

describe('TextFormField / FormControl', () => {
  it('enlaza etiqueta, control, descripción y contador; sin error no hay aria-invalid', () => {
    render(<Harness />)
    const input = screen.getByLabelText(/Nombre/)
    expect(input).toHaveAttribute('id')
    expect(input).not.toHaveAttribute('aria-invalid')
    const describedBy = input.getAttribute('aria-describedby')!.split(' ')
    expect(describedBy).toHaveLength(2) // descripción y contador, no mensaje
    expect(document.getElementById(describedBy[0])).toHaveTextContent('Como en el DNI')
    expect(document.getElementById(describedBy[1])).toHaveTextContent('0/5')
  })

  it('sin descripción ni contador, aria-describedby no apunta a ids que no existen', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const bio = screen.getByLabelText('Bio')
    expect(bio).not.toHaveAttribute('aria-describedby')
    await user.type(bio, 'demasiado largo')
    await user.tab()
    await waitFor(() => expect(bio).toHaveAttribute('aria-invalid', 'true'))
    const ids = bio.getAttribute('aria-describedby')!.split(' ')
    expect(ids.every((id) => document.getElementById(id))).toBe(true)
  })

  it('al salir vacío: mensaje en su campo, aria-invalid y aria-describedby apuntando al mensaje', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = screen.getByLabelText(/Nombre/)
    await user.click(input)
    await user.tab()
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    const ids = input.getAttribute('aria-describedby')!.split(' ')
    expect(ids).toHaveLength(3)
    const message = ids.map((id) => document.getElementById(id)).find((el) => el?.textContent === 'Obligatorio')
    expect(message).toBeTruthy()
    expect(screen.getByText('Nombre', { selector: 'label' })).toHaveClass('text-destructive')
  })

  it('el error desaparece al corregir y deja de estar aria-invalid', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = screen.getByLabelText(/Nombre/)
    await user.click(input)
    await user.tab()
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    await user.type(input, 'Ana')
    await waitFor(() => expect(input).not.toHaveAttribute('aria-invalid'))
    expect(screen.queryByText('Obligatorio')).toBeNull()
  })

  it('contador «N/máx» y maxLength; el contador sigue lo escrito', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = screen.getByLabelText(/Nombre/)
    expect(input).toHaveAttribute('maxLength', '5')
    await user.type(input, 'abc')
    expect(screen.getByText('3/5')).toBeInTheDocument()
    // Sin max no hay contador ni maxLength.
    expect(screen.getByLabelText('Bio')).not.toHaveAttribute('maxLength')
    expect(screen.getAllByText(/\/\d+$/)).toHaveLength(1)
  })

  it('un error del servidor (setError) se pinta igual que uno de zod', async () => {
    let captured: ReturnType<typeof useForm<z.infer<typeof schema>>> | undefined
    render(<Harness onForm={(form) => (captured = form)} />)
    act(() => captured!.setError('name', { type: 'server', message: 'Ya existe' }))
    expect(await screen.findByText('Ya existe')).toBeInTheDocument()
    expect(screen.getByLabelText(/Nombre/)).toHaveAttribute('aria-invalid', 'true')
  })

  it('el asterisco de required solo es visual: la obligatoriedad la fija el esquema', () => {
    render(<Harness />)
    expect(screen.getByLabelText(/Nombre/)).not.toBeRequired()
  })
})

describe('FormField + FormControl con un control propio', () => {
  it('pone id y aria-invalid en el hijo', async () => {
    function Custom() {
      const form = useForm({ resolver: zodResolver(z.object({ x: z.string().min(1) })), defaultValues: { x: '' } })
      return (
        <Form {...form}>
          <form noValidate onSubmit={form.handleSubmit(() => {})}>
            <FormField
              name="x"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Equis</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <button type="submit">Enviar</button>
          </form>
        </Form>
      )
    }
    const user = userEvent.setup()
    render(<Custom />)
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    const input = await screen.findByLabelText('Equis')
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    const targets = input.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id))
    expect(targets.some((el) => el?.textContent === 'Obligatorio')).toBe(true)
  })
})
