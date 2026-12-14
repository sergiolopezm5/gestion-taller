// @vitest-environment jsdom
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SignaturePadField } from '@/features/workOrders/components/signature-pad-field'

const SIGNATURE = 'data:image/png;base64,AAAA'

const { pads, FakePad } = vi.hoisted(() => {
  const pads: Array<InstanceType<typeof FakePad>> = []
  class FakePad {
    empty = true
    fromDataURL = vi.fn<(url: string) => Promise<void>>(async () => {
      this.empty = false
    })
    toDataURL = vi.fn(() => 'data:image/png;base64,AAAA')
    isEmpty = vi.fn(() => this.empty)
    toData = vi.fn(() => [] as unknown[])
    clear = vi.fn(() => {
      this.empty = true
    })
    off = vi.fn()
    constructor() {
      pads.push(this)
    }
  }
  return { pads, FakePad }
})
vi.mock('signature_pad', () => ({ default: FakePad }))

beforeEach(() => {
  pads.length = 0
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})

describe('SignaturePadField (T-0079)', () => {
  it('montarse con un valor lo pinta y no emite nada (volver a montarse no borra la firma)', () => {
    const onChange = vi.fn()
    const first = render(<SignaturePadField value={SIGNATURE} onChange={onChange} />)
    expect(pads[0].fromDataURL).toHaveBeenCalledWith(SIGNATURE)
    expect(screen.getByText('Firmado')).toBeInTheDocument()
    first.unmount()

    render(<SignaturePadField value={SIGNATURE} onChange={onChange} />)
    expect(pads[1].fromDataURL).toHaveBeenCalledWith(SIGNATURE)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('montarse sin valor ni cambio de resetKey no emite null', () => {
    const onChange = vi.fn()
    render(<SignaturePadField value={null} resetKey={0} onChange={onChange} />)
    expect(onChange).not.toHaveBeenCalled()
    expect(pads[0].fromDataURL).not.toHaveBeenCalled()
  })

  it('cambiar resetKey vacía el pad y emite null', () => {
    const onChange = vi.fn()
    const { rerender } = render(<SignaturePadField value={SIGNATURE} resetKey={0} onChange={onChange} />)
    rerender(<SignaturePadField value={SIGNATURE} resetKey={1} onChange={onChange} />)
    expect(pads[0].clear).toHaveBeenCalled()
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('un value que pasa a null desde fuera vacía el canvas y marca «Pendiente»', () => {
    const { rerender } = render(<SignaturePadField value={SIGNATURE} onChange={vi.fn()} />)
    pads[0].clear.mockClear()
    rerender(<SignaturePadField value={null} onChange={vi.fn()} />)
    expect(pads[0].clear).toHaveBeenCalled()
    expect(screen.getByText('Pendiente')).toBeInTheDocument()
  })

  it('un value nuevo desde fuera se pinta en el canvas', () => {
    const other = 'data:image/png;base64,BBBB'
    const { rerender } = render(<SignaturePadField value={null} onChange={vi.fn()} />)
    rerender(<SignaturePadField value={other} onChange={vi.fn()} />)
    expect(pads[0].fromDataURL).toHaveBeenCalledWith(other)
  })

  it('lo que emite el propio pad no se vuelve a pintar al volver como value (sin bucle)', async () => {
    function Parent() {
      const [value, setValue] = useState<string | null>(null)
      return <SignaturePadField value={value} onChange={setValue} />
    }
    const { container } = render(<Parent />)
    pads[0].empty = false
    pads[0].toData.mockReturnValue([{}])
    await userEvent.setup().pointer({ target: container.querySelector('canvas')!, keys: '[MouseLeft]' })
    expect(await screen.findByText('Firmado')).toBeInTheDocument()
    expect(pads[0].fromDataURL).not.toHaveBeenCalled()
  })
})
