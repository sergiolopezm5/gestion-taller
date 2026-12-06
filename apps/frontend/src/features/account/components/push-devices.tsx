import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { queryKeys } from '@/shared/api/query-keys'
import { formatDateOnly } from '@/shared/lib/format'
import { listPushDevices, removeAllPushDevices, removePushDevice, type PushDevice } from '@/shared/pwa/push-api'
import { unsubscribeThisDevice } from '@/shared/pwa/push-client'
import { StatusBadge } from '@/shared/ui/status-badge'
import { useToast } from '@/shared/ui/use-toast'
import { pushErrorMessage } from '../lib/push-copy'
import type { usePushDevice } from '../hooks/use-push-device'

/** «Mis dispositivos» (spec §4.4, D-269): solo los del propio usuario y nunca su endpoint. */
export function PushDevices({ pushDevice }: { pushDevice: ReturnType<typeof usePushDevice> }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { device, refresh } = pushDevice
  const [confirmAll, setConfirmAll] = useState(false)

  const devicesQuery = useQuery({
    queryKey: queryKeys.pushDevices(device.endpointHash),
    queryFn: () => listPushDevices(device.endpointHash),
    enabled: device.ready,
  })

  async function afterRemoval(includesThisDevice: boolean) {
    // Si no, la resincronización del próximo arranque lo volvería a dar de alta.
    if (includesThisDevice) await unsubscribeThisDevice()
    await refresh()
    await queryClient.invalidateQueries({ queryKey: queryKeys.pushDevicesAll })
  }

  const removeOne = useMutation({
    mutationFn: async (target: PushDevice) => {
      await removePushDevice(target.id)
      await afterRemoval(target.current)
    },
    onSuccess: () => toast({ title: 'Dispositivo quitado', tone: 'success' }),
  })

  const removeAll = useMutation({
    mutationFn: async () => {
      await removeAllPushDevices()
      await afterRemoval(true)
    },
    onSuccess: () => {
      setConfirmAll(false)
      toast({ title: 'Se han quitado todos tus dispositivos', tone: 'success' })
    },
  })

  const devices = devicesQuery.data ?? []
  const error = removeOne.error ?? removeAll.error ?? devicesQuery.error

  return (
    <section className="space-y-3 rounded-surface border bg-card p-4 shadow-card" aria-labelledby="push-devices-title">
      <div className="space-y-1">
        <h2 id="push-devices-title" className="text-base font-semibold">
          Mis dispositivos
        </h2>
        <p className="text-sm text-muted-foreground">Los dispositivos en los que recibes los avisos.</p>
      </div>

      {devicesQuery.isSuccess && devices.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ningún dispositivo recibe tus avisos.</p>
      ) : null}

      {devices.length > 0 ? (
        <ul className="divide-y rounded-control border">
          {devices.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-3 py-2">
              <Smartphone className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span className="min-w-0 truncate">{item.deviceLabel || 'Dispositivo'}</span>
                  {item.current ? <StatusBadge tone="info">Este dispositivo</StatusBadge> : null}
                </p>
                <p className="text-sm text-muted-foreground">Desde el {formatDateOnly(item.createdAt)}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={removeOne.isPending || removeAll.isPending}
                onClick={() => removeOne.mutate(item)}
                aria-label={`Quitar ${item.deviceLabel || 'dispositivo'}`}
              >
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {pushErrorMessage(error, 'devices')}
        </p>
      ) : null}

      {devices.length > 0 ? (
        <Button variant="outline" onClick={() => setConfirmAll(true)} disabled={removeAll.isPending}>
          Quitar todos
        </Button>
      ) : null}

      <AlertDialog open={confirmAll} onOpenChange={(open) => !removeAll.isPending && setConfirmAll(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Quitar todos los dispositivos</AlertDialogTitle>
            <AlertDialogDescription>
              Dejarás de recibir avisos en todos tus dispositivos, también en este. Puedes volver a activarlos
              cuando quieras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button type="button" variant="outline" disabled={removeAll.isPending}>
                Cancelar
              </Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                type="button"
                variant="destructive"
                disabled={removeAll.isPending}
                onClick={(event) => {
                  event.preventDefault()
                  removeAll.mutate()
                }}
              >
                {removeAll.isPending ? 'Quitando…' : 'Quitar todos'}
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
