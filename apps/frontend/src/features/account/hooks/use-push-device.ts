import { useCallback, useEffect, useState } from 'react'
import { getCurrentSubscription, notificationPermission, sha256Hex } from '@/shared/pwa/push-client'

export type PushDeviceState = {
  ready: boolean
  permission: NotificationPermission
  hasSubscription: boolean
  /** sha256 del endpoint de este navegador: el endpoint en sí no sale de aquí. */
  endpointHash: string | null
}

async function readDevice(): Promise<PushDeviceState> {
  const subscription = await getCurrentSubscription()
  const endpointHash = subscription ? await sha256Hex(subscription.endpoint).catch(() => null) : null
  return { ready: true, permission: notificationPermission(), hasSubscription: subscription !== null, endpointHash }
}

/** Permiso y suscripción de este navegador, con `refresh()` tras activar o quitar. */
export function usePushDevice() {
  const [device, setDevice] = useState<PushDeviceState>(() => ({
    ready: false,
    permission: notificationPermission(),
    hasSubscription: false,
    endpointHash: null,
  }))

  const refresh = useCallback(async () => {
    const next = await readDevice()
    setDevice(next)
    return next
  }, [])

  useEffect(() => {
    let cancelled = false
    void readDevice().then((next) => {
      if (!cancelled) setDevice(next)
    })
    return () => {
      cancelled = true
    }
  }, [])

  return { device, refresh }
}
