import { useEffect, useState, type FormEvent } from 'react'
import { Archive, Pencil, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import {
  useAssignStagingSlot,
  useCreateStagingSlot,
  useDeleteStagingSlot,
  useStagingSlots,
  useUpdateStagingSlot,
} from '@/features/workshopBoard/hooks/use-workshop-board'
import { KIT_LABELS } from '@/features/workshopBoard/model/display'
import type { StagingKitStatus, WorkshopLabor } from '@/features/workshopBoard/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { EmptyState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

export function StagingAssignmentDialog({
  labor,
  open,
  onOpenChange,
}: {
  labor: WorkshopLabor | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const slotsQuery = useStagingSlots(true, open)
  const mutation = useAssignStagingSlot()
  const [slotId, setSlotId] = useState('')
  const [kitStatus, setKitStatus] = useState<StagingKitStatus>('PENDING')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const timeout = window.setTimeout(() => setSlotId(slotsQuery.data?.[0]?.id ?? ''), 0)
    return () => window.clearTimeout(timeout)
  }, [open, slotsQuery.data])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!labor || !slotId) return
    setError(null)
    try {
      await mutation.mutateAsync({ workOrderId: labor.workOrder.id, stagingSlotId: slotId, kitStatus })
      onOpenChange(false)
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0">
        <DialogHeader>
          <DialogTitle>Asignar hueco de preparación</DialogTitle>
          <DialogDescription>
            {labor?.workOrder.plate || labor?.workOrder.internalNumber} · {labor?.name}
          </DialogDescription>
        </DialogHeader>
        <form id="assign-staging-form" onSubmit={submit} className="space-y-4 p-4">
          {slotsQuery.isLoading ? <LoadingState /> : null}
          {!slotsQuery.isLoading && slotsQuery.data?.length === 0 ? (
            <EmptyState title="No hay huecos disponibles" subtitle="Libera un hueco o crea uno desde Gestionar estanterías." />
          ) : null}
          {slotsQuery.data?.length ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="staging-slot">Hueco</Label>
                <Select id="staging-slot" value={slotId} onChange={(event) => setSlotId(event.target.value)}>
                  {slotsQuery.data.map((slot) => <option key={slot.id} value={slot.id}>{slot.code}</option>)}
                </Select>
                <p className="text-xs text-muted-foreground">Se sugiere el primer hueco disponible.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="staging-kit-status">Estado del kit</Label>
                <Select id="staging-kit-status" value={kitStatus} onChange={(event) => setKitStatus(event.target.value as StagingKitStatus)}>
                  {(['PENDING', 'PARTIAL', 'READY'] as StagingKitStatus[]).map((status) => (
                    <option key={status} value={status}>{KIT_LABELS[status]}</option>
                  ))}
                </Select>
              </div>
            </>
          ) : null}
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        </form>
        <DialogFooter>
          <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button form="assign-staging-form" type="submit" disabled={!slotId || mutation.isPending}>Asignar hueco</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function StagingSlotsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { prompt, confirm } = useAppAlert()
  const slotsQuery = useStagingSlots(false, open)
  const createMutation = useCreateStagingSlot()
  const updateMutation = useUpdateStagingSlot()
  const deleteMutation = useDeleteStagingSlot()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const busy = createMutation.isPending || updateMutation.isPending || deleteMutation.isPending

  async function createSlot(event: FormEvent) {
    event.preventDefault()
    if (!code.trim()) return
    setError(null)
    try {
      await createMutation.mutateAsync(code.trim())
      setCode('')
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  async function renameSlot(slotId: string, currentCode: string) {
    const nextCode = await prompt({
      title: 'Renombrar hueco',
      input: { label: 'Código', defaultValue: currentCode, required: true },
      confirmAction: { label: 'Guardar' },
    })
    if (!nextCode || nextCode === currentCode) return
    try {
      await updateMutation.mutateAsync({ slotId, payload: { code: nextCode } })
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  async function toggleSlot(slotId: string, isActive: boolean) {
    try {
      if (isActive) {
        const accepted = await confirm({
          tone: 'warning',
          title: 'Desactivar hueco',
          description: 'Dejará de estar disponible para nuevas asignaciones.',
          confirmAction: { label: 'Desactivar' },
        })
        if (!accepted) return
        await deleteMutation.mutateAsync(slotId)
      } else {
        await updateMutation.mutateAsync({ slotId, payload: { isActive: true } })
      }
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0">
        <DialogHeader>
          <DialogTitle>Estanterías de preparación</DialogTitle>
          <DialogDescription>Configura los huecos temporales donde se preparan los recambios de cada OT.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 p-4">
          <form onSubmit={createSlot} className="flex gap-2">
            <Input value={code} onChange={(event) => setCode(event.target.value)} placeholder="Ej. 1-A" maxLength={40} aria-label="Código del nuevo hueco" />
            <Button type="submit" disabled={busy || !code.trim()}><Plus /> Añadir</Button>
          </form>
          {slotsQuery.isLoading ? <LoadingState /> : null}
          {slotsQuery.data?.length === 0 ? <EmptyState title="Aún no hay huecos" /> : null}
          <div className="max-h-[52vh] space-y-2 overflow-y-auto">
            {slotsQuery.data?.map((slot) => {
              const assignment = slot.assignments?.[0]
              return (
                <div key={slot.id} className="flex items-center gap-3 rounded-control border p-3">
                  <span className="rounded bg-slate-900 px-2 py-1 font-mono text-sm font-bold text-white">{slot.code}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{slot.isActive ? assignment ? 'Ocupado' : 'Disponible' : 'Inactivo'}</p>
                    {assignment ? <p className="truncate text-xs text-muted-foreground">{assignment.workOrder.internalNumber} · {assignment.workOrder.vehiclePlateText || 'Sin matrícula'}</p> : null}
                  </div>
                  <Button size="icon" variant="ghost" disabled={busy} onClick={() => void renameSlot(slot.id, slot.code)} aria-label={`Renombrar ${slot.code}`}><Pencil /></Button>
                  <Button size="icon" variant="ghost" disabled={busy || Boolean(assignment)} onClick={() => void toggleSlot(slot.id, slot.isActive)} aria-label={slot.isActive ? `Desactivar ${slot.code}` : `Activar ${slot.code}`}>
                    {slot.isActive ? <Archive /> : <RotateCcw />}
                  </Button>
                </div>
              )
            })}
          </div>
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        </div>
        <DialogFooter><Button type="button" onClick={() => onOpenChange(false)}>Cerrar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
