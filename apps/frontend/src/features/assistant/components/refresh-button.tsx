import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { REFRESH_PATCH } from '@/features/assistant/lib/appointment-edits'
import type { PatchHandler } from '@/features/assistant/model/types'

/** «Buscar de nuevo» tras un `FAILED` de cita: vuelve a resolver contra la agenda actual sin perder el borrador. */
export function RefreshButton({
  actionKey,
  disabled,
  onPatch,
}: {
  actionKey: string
  disabled?: boolean
  onPatch: PatchHandler
}) {
  return (
    <Button type="button" variant="outline" className="min-h-11 w-full gap-2 lg:min-h-0 lg:w-auto" disabled={disabled} onClick={() => onPatch(actionKey, REFRESH_PATCH)}>
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      Buscar de nuevo
    </Button>
  )
}
