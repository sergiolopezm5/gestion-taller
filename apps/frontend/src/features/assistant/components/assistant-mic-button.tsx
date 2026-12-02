import { Mic } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAssistantEnabled } from '@/features/assistant/hooks/use-assistant'
import { useAssistantPanel } from '@/features/assistant/hooks/assistant-context'
import { useOpenAssistant } from '@/features/assistant/hooks/use-open-assistant'
import { cn } from '@/lib/utils'

/**
 * Botón destacado del sidebar (encima de «Inicio»). Plegado: solo el icono en un cuadrado.
 * Abre el panel, no navega. Se oculta si el asistente no está activo.
 */
export function AssistantSidebarButton({
  collapsed,
  className,
  onOpened,
}: {
  collapsed: boolean
  className?: string
  onOpened?: () => void
}) {
  const { enabled, openAssistant } = useOpenAssistant()
  if (!enabled) return null

  return (
    <Button
      type="button"
      size={collapsed ? 'icon' : 'default'}
      title={collapsed ? 'Asistente' : undefined}
      className={cn(
        'bg-cta text-cta-foreground hover:bg-cta-hover',
        collapsed ? 'mx-auto mb-2 lg:h-9 lg:w-9' : 'mb-2 w-full justify-start gap-3 px-3 lg:h-[38px]',
        className,
      )}
      onClick={() => {
        onOpened?.()
        openAssistant()
      }}
    >
      <Mic className="h-4 w-4" aria-hidden="true" />
      {collapsed ? <span className="sr-only">Asistente</span> : 'Asistente'}
    </Button>
  )
}

/** Micrófono del hueco central de la barra inferior móvil (el mismo estilo que el «+» de crear). */
export function AssistantBarButton() {
  const { openAssistant } = useOpenAssistant()
  return (
    <Button
      type="button"
      size="icon"
      aria-label="Asistente de voz"
      className="mx-1 my-1.5 h-11 w-11 shrink-0 bg-cta text-cta-foreground shadow-card transition-transform hover:bg-cta-hover active:scale-95"
      onClick={openAssistant}
    >
      <Mic className="h-5 w-5" aria-hidden="true" />
    </Button>
  )
}

/** Micrófono de la ficha de OT: abre el panel con esa orden como contexto. */
export function AssistantOrderButton({ workOrderId }: { workOrderId: string }) {
  const enabled = useAssistantEnabled()
  const { open } = useAssistantPanel()
  if (!enabled) return null

  return (
    <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => open({ contextWorkOrderId: workOrderId })}>
      <Mic className="h-4 w-4" aria-hidden="true" />
      Asistente
    </Button>
  )
}
