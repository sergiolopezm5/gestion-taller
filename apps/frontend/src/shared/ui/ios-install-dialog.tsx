import { Share } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SidePanel } from '@/shared/ui/side-panel'

const STEPS = [
  'Toca Compartir (el cuadrado con una flecha hacia arriba).',
  'Elige «Añadir a pantalla de inicio».',
  'Toca «Añadir».',
]

/** Pasos para instalar la app en iPhone y iPad, donde no hay aviso del navegador (§4.1). */
export function IosInstallDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title="Instalar app en el iPhone"
      description="Se añade a la pantalla de inicio desde Safari."
      footer={
        <Button className="w-full" onClick={() => onOpenChange(false)}>
          Entendido
        </Button>
      }
    >
      <ol className="space-y-3">
        {STEPS.map((step, index) => (
          <li key={step} className="flex items-start gap-3 text-sm">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">
              {index + 1}
            </span>
            <span className="min-w-0 pt-1">
              {index === 0 ? <Share className="mr-1.5 inline h-4 w-4 align-text-bottom" aria-hidden="true" /> : null}
              {step}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-5 rounded-control border bg-muted/40 p-3 text-sm text-muted-foreground">
        Para recibir avisos necesitas iOS 16.4 o posterior y abrir la app desde el icono.
      </p>
    </SidePanel>
  )
}
