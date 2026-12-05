import { Mic } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { CaptureStep } from '@/features/assistant/components/capture-step'
import { PanelFooter } from '@/features/assistant/components/panel-footer'
import { ReviewStep } from '@/features/assistant/components/review-step'
import { useAssistantCapabilities } from '@/features/assistant/hooks/use-assistant'
import { useAssistantFlow, type FlowPhase } from '@/features/assistant/hooks/use-assistant-flow'
import { useInputEnvironment } from '@/features/assistant/hooks/use-input-environment'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { AdaptiveDrawer } from '@/shared/ui/adaptive-drawer'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const TITLES: Record<FlowPhase, string> = {
  loading: 'Borrador',
  capture: 'Asistente de voz',
  redictate: 'Volver a hablar',
  review: 'Revisa la orden',
  done: 'Orden aplicada',
}

const DESCRIPTIONS: Record<FlowPhase, string> = {
  loading: 'Cargando el borrador…',
  capture: 'Habla o escribe qué quieres hacer, por ejemplo «para fichaje».',
  redictate: 'Dime qué corregir y lo cambio en el borrador.',
  review: 'Comprueba lo que he entendido y confirma con un toque.',
  done: 'Esto es lo que ha pasado con tu orden.',
}

/**
 * Panel del asistente: hoja inferior en móvil y panel lateral en escritorio, con el mismo
 * cuerpo y pie. Se monta con otra `key` en cada apertura, así el estado siempre empieza limpio.
 */
export function AssistantPanel({
  open,
  contextWorkOrderId,
  draftId,
  onClose,
}: {
  open: boolean
  contextWorkOrderId: string | null
  /** Borrador abierto que se retoma desde la bandeja. */
  draftId: string | null
  onClose: () => void
}) {
  const isMobile = useIsMobile()
  const capabilities = useAssistantCapabilities()
  const environment = useInputEnvironment(capabilities.data)
  const flow = useAssistantFlow({ contextWorkOrderId, draftId, onClose })

  const { confirm } = useAppAlert()

  function handleOpenChange(next: boolean) {
    if (next) return
    flow.dispose()
    onClose()
  }

  // En móvil, arrastrar la hoja o tocar fuera también cierra: con un borrador abierto en pantalla
  // se pregunta antes, porque cerrar lo descarta.
  async function confirmMobileClose() {
    if (flow.phase !== 'review' || flow.draft?.status !== 'OPEN' || flow.resumed) return true
    return confirm({
      tone: 'warning',
      title: 'Descartar la orden',
      description: 'Si cierras ahora, la orden no se aplica y se descarta.',
      confirmAction: { label: 'Descartar', variant: 'destructive' },
    })
  }

  const body = !environment ? (
    capabilities.isError ? (
      <ErrorState message="No se pudo cargar el asistente. Inténtalo de nuevo más tarde." />
    ) : (
      <LoadingState />
    )
  ) : flow.phase === 'loading' ? (
    <LoadingState label="Cargando el borrador…" />
  ) : flow.phase === 'capture' || flow.phase === 'redictate' || !flow.draft ? (
    <CaptureStep flow={flow} environment={environment} hasContextOrder={Boolean(contextWorkOrderId)} onNavigate={() => handleOpenChange(false)} />
  ) : (
    <ReviewStep draft={flow.draft} flow={flow} capabilities={capabilities.data} onNavigate={() => handleOpenChange(false)} />
  )
  const footer = environment ? <PanelFooter flow={flow} capabilities={capabilities.data} onClose={() => handleOpenChange(false)} /> : null

  const title = flow.draft?.status === 'PENDING_APPROVAL' ? 'Enviada a aprobación' : TITLES[flow.phase]
  const description = DESCRIPTIONS[flow.phase]

  if (isMobile) {
    return (
      <AdaptiveDrawer
        open={open}
        onOpenChange={handleOpenChange}
        onRequestClose={confirmMobileClose}
        title={title}
        description={description}
        footer={footer}>
        {body}
      </AdaptiveDrawer>
    )
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="right"
        // Cerrar descarta el borrador: con uno en pantalla solo se sale con la X, Descartar o Escape.
        onInteractOutside={(event) => {
          if (flow.phase !== 'capture') event.preventDefault()
        }}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md md:py-0">
        <SheetHeader className="shrink-0 space-y-1 border-b p-4 pr-16">
          <SheetTitle className="flex items-center gap-2">
            <Mic className="h-5 w-5 text-primary" aria-hidden="true" />
            {title}
          </SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{body}</div>
        {footer ? <div className="shrink-0 border-t p-4">{footer}</div> : null}
      </SheetContent>
    </Sheet>
  )
}
