// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setMobileViewport } from '@/test/setup'
import { ServiceStatusSelect } from './service-status-select'

afterEach(() => setMobileViewport(false))

describe('ServiceStatusSelect', () => {
  it('escritorio: icono y texto, sin <select> nativo', () => {
    setMobileViewport(false)
    const { container } = render(<ServiceStatusSelect status="IN_PROGRESS" onChange={vi.fn()} />)
    const trigger = screen.getByRole('button', { name: 'Estado: En curso' })
    expect(trigger.textContent).toContain('En curso')
    expect(trigger.querySelector('svg')).not.toBeNull()
    expect(container.querySelector('select')).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('móvil: solo el icono, el texto queda en el aria-label', () => {
    setMobileViewport(true)
    const { container } = render(<ServiceStatusSelect status="DONE" onChange={vi.fn()} />)
    const trigger = screen.getByRole('button', { name: 'Estado: Completado' })
    expect(trigger.textContent?.trim()).toBe('')
    expect(trigger.querySelector('svg')).not.toBeNull()
    expect(container.querySelector('select')).toBeNull()
  })

  it('elegir una opción llama a onChange con el estado', async () => {
    setMobileViewport(false)
    const onChange = vi.fn()
    render(<ServiceStatusSelect status="DRAFT" onChange={onChange} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Estado: Borrador' }))
    await user.click(await screen.findByRole('menuitem', { name: /Completado/ }))
    expect(onChange).toHaveBeenCalledWith('DONE')
  })

  it('deshabilitado no abre el menú', () => {
    render(<ServiceStatusSelect status="DRAFT" onChange={vi.fn()} disabled />)
    const trigger = screen.getByRole('button', { name: 'Estado: Borrador' })
    expect(trigger).toBeDisabled()
    fireEvent.click(trigger)
    expect(screen.queryByRole('menuitem')).toBeNull()
  })
})
