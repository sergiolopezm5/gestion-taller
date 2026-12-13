import { useEffect, useRef, useState } from 'react'
import SignaturePad from 'signature_pad'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function SignaturePadField({
  label = 'Firma del cliente',
  description,
  disabled,
  resetKey,
  onChange,
}: {
  label?: string
  description?: string
  disabled?: boolean
  resetKey?: number | string
  onChange: (signatureImageDataUrl: string | null) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const signaturePadRef = useRef<SignaturePad | null>(null)
  const [isSigned, setIsSigned] = useState(false)
  const [prevResetKey, setPrevResetKey] = useState(resetKey)

  // Al cambiar resetKey, la etiqueta vuelve a «Pendiente» en el mismo render (sin setState en el efecto).
  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey)
    setIsSigned(false)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const resizeCanvas = () => {
      const ratio = Math.max(window.devicePixelRatio || 1, 1)
      const previousSignature = signaturePadRef.current?.isEmpty()
        ? null
        : signaturePadRef.current?.toDataURL('image/png')

      canvas.width = Math.floor(canvas.offsetWidth * ratio)
      canvas.height = Math.floor(canvas.offsetHeight * ratio)
      const context = canvas.getContext('2d')
      context?.scale(ratio, ratio)
      signaturePadRef.current?.clear()

      if (previousSignature) {
        void signaturePadRef.current?.fromDataURL(previousSignature)
      }
    }

    const pad = new SignaturePad(canvas, {
      backgroundColor: 'rgb(255, 255, 255)',
      penColor: 'rgb(17, 24, 39)',
      minWidth: 0.8,
      maxWidth: 2.4,
    })
    signaturePadRef.current = pad
    resizeCanvas()

    window.addEventListener('resize', resizeCanvas)
    return () => {
      window.removeEventListener('resize', resizeCanvas)
      pad.off()
      signaturePadRef.current = null
    }
  }, [])

  // Lo externo (canvas y el formulario del padre) se sincroniza en el efecto.
  useEffect(() => {
    signaturePadRef.current?.clear()
    onChange(null)
  }, [onChange, resetKey])

  const emitChange = () => {
    const pad = signaturePadRef.current
    if (!pad || pad.isEmpty()) {
      setIsSigned(false)
      onChange(null)
      return
    }
    setIsSigned(true)
    onChange(pad.toDataURL('image/png'))
  }

  const clear = () => {
    signaturePadRef.current?.clear()
    setIsSigned(false)
    onChange(null)
  }

  return (
    <div className="space-y-2 rounded-lg border bg-background p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{label}</p>
          {description ? <p className="mt-1 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-xs font-medium',
            isSigned ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground',
          )}
        >
          {isSigned ? 'Firmado' : 'Pendiente'}
        </span>
      </div>

      <canvas
        ref={canvasRef}
        className={cn(
          'h-40 w-full touch-none rounded-md border bg-white shadow-inner',
          disabled && 'pointer-events-none opacity-60',
        )}
        onPointerUp={emitChange}
        onPointerLeave={emitChange}
        onTouchEnd={emitChange}
        onMouseUp={emitChange}
      />

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">Puede firmar con dedo, lápiz táctil o ratón.</p>
        <Button type="button" variant="outline" size="sm" onClick={clear} disabled={disabled || !isSigned}>
          Limpiar
        </Button>
      </div>
    </div>
  )
}
