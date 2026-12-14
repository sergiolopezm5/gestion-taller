import { useEffect, useRef, useState } from 'react'
import SignaturePad from 'signature_pad'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function SignaturePadField({
  label = 'Firma del cliente',
  description,
  disabled,
  resetKey,
  value,
  onChange,
}: {
  label?: string
  description?: string
  disabled?: boolean
  /** Al cambiar (nunca al montarse) vacía el pad y emite `null`. */
  resetKey?: number | string
  /**
   * Firma actual (dataURL; `''` o `null` = sin firmar). Si se pasa, el pad la pinta al montarse y
   * sigue sus cambios desde fuera (p. ej. un `reset` del formulario): volver a montarse no la borra (T-0079).
   */
  value?: string | null
  onChange: (signatureImageDataUrl: string | null) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const signaturePadRef = useRef<SignaturePad | null>(null)
  const controlled = value !== undefined
  const normalizedValue = value || null
  const [isSigned, setIsSigned] = useState(Boolean(normalizedValue))
  const [prevResetKey, setPrevResetKey] = useState(resetKey)
  // Último valor que el canvas ya refleja (lo emitido por el pad o lo pintado desde `value`).
  const shownValue = useRef<string | null>(null)
  const appliedResetKey = useRef(resetKey)
  const initialValue = useRef(normalizedValue)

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
      // La firma conocida manda: si se acaba de pintar desde un dataURL, el canvas aún puede estar en blanco.
      const previousSignature = signaturePadRef.current?.isEmpty()
        ? null
        : (shownValue.current ?? signaturePadRef.current?.toDataURL('image/png'))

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
    if (initialValue.current) {
      shownValue.current = initialValue.current
      void pad.fromDataURL(initialValue.current)
    }

    window.addEventListener('resize', resizeCanvas)
    return () => {
      window.removeEventListener('resize', resizeCanvas)
      pad.off()
      signaturePadRef.current = null
    }
  }, [])

  // Lo externo (canvas y el formulario del padre) se sincroniza en el efecto, y solo si la clave cambia.
  useEffect(() => {
    if (appliedResetKey.current === resetKey) return
    appliedResetKey.current = resetKey
    signaturePadRef.current?.clear()
    shownValue.current = null
    onChange(null)
  }, [onChange, resetKey])

  // Controlado: si el valor cambia desde fuera, el canvas lo sigue (vaciarlo o pintar otra firma).
  const [prevValue, setPrevValue] = useState(normalizedValue)
  if (controlled && normalizedValue !== prevValue) {
    setPrevValue(normalizedValue)
    setIsSigned(Boolean(normalizedValue))
  }
  useEffect(() => {
    if (!controlled || normalizedValue === shownValue.current) return
    const pad = signaturePadRef.current
    if (!pad) return
    shownValue.current = normalizedValue
    pad.clear()
    if (normalizedValue) void pad.fromDataURL(normalizedValue)
  }, [controlled, normalizedValue])

  const emit = (dataUrl: string | null) => {
    shownValue.current = dataUrl
    setIsSigned(Boolean(dataUrl))
    onChange(dataUrl)
  }

  const emitChange = () => {
    const pad = signaturePadRef.current
    if (!pad || pad.isEmpty()) {
      emit(null)
      return
    }
    // Firma pintada desde un dataURL y sin trazos nuevos: no ha cambiado (y la imagen puede no
    // haberse cargado aún en el canvas, así que `toDataURL` daría un lienzo en blanco).
    if (pad.toData().length === 0 && shownValue.current) return
    emit(pad.toDataURL('image/png'))
  }

  const clear = () => {
    signaturePadRef.current?.clear()
    emit(null)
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
