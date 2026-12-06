import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, CheckCircle2, Info, Send, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { queryKeys } from '@/shared/api/query-keys'
import { isAppMode } from '@/shared/pwa/display-mode'
import { detectIos } from '@/shared/pwa/install'
import {
  getPushPreferences,
  putPushPreferences,
  sendTestPush,
  type PushConfig,
  type PushPreference,
} from '@/shared/pwa/push-api'
import { enablePush } from '@/shared/pwa/push-client'
import { pushState } from '@/shared/pwa/push-state'
import { useToast } from '@/shared/ui/use-toast'
import { PUSH_KIND_COPY, pushErrorMessage, pushStateMessage, testResultMessage } from '../lib/push-copy'
import type { usePushDevice } from '../hooks/use-push-device'

type Props = {
  config: PushConfig
  pushDevice: ReturnType<typeof usePushDevice>
  /** Pasos para instalar en iPhone (el mismo diálogo que «Instalar app»). */
  onShowInstallSteps?: () => void
}

/** «Avisos» en `/cuenta/app` (spec §4.4): activar en este dispositivo, qué avisos y prueba. */
export function PushSettings({ config, pushDevice, onShowInstallSteps }: Props) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { device, refresh } = pushDevice
  const [enabling, setEnabling] = useState(false)
  const [enableError, setEnableError] = useState<string | null>(null)

  const state = pushState({
    serverEnabled: config.enabled,
    isSecureContext: window.isSecureContext,
    hasServiceWorker: 'serviceWorker' in navigator,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
    isIos: detectIos(navigator),
    isAppMode: isAppMode(),
    permission: device.permission,
    hasSubscription: device.hasSubscription,
  })
  const blockedMessage = pushStateMessage(state)

  const preferencesQuery = useQuery({ queryKey: queryKeys.pushPreferences, queryFn: getPushPreferences })
  const preferenceMutation = useMutation({
    mutationFn: (item: PushPreference) => putPushPreferences([item]),
    onSuccess: (items) => queryClient.setQueryData(queryKeys.pushPreferences, items),
  })
  const testMutation = useMutation({
    mutationFn: sendTestPush,
    onSuccess: ({ sent }) => toast({ title: testResultMessage(sent), tone: sent > 0 ? 'success' : 'info' }),
  })

  // Va directo en el clic: `enablePush` pide el permiso antes de esperar nada (iOS exige el gesto).
  async function handleEnable() {
    setEnableError(null)
    setEnabling(true)
    try {
      const permission = await enablePush(config)
      if (permission === 'granted') {
        toast({ title: 'Avisos activados en este dispositivo', tone: 'success' })
        await queryClient.invalidateQueries({ queryKey: queryKeys.pushDevicesAll })
      }
    } catch (error) {
      setEnableError(pushErrorMessage(error, 'enable'))
    } finally {
      await refresh()
      setEnabling(false)
    }
  }

  const preferences = preferencesQuery.data ?? []
  const pendingKind = preferenceMutation.isPending ? preferenceMutation.variables?.kind : null

  return (
    <section className="space-y-4 rounded-surface border bg-card p-4 shadow-card" aria-labelledby="push-title">
      <div className="space-y-1">
        <h2 id="push-title" className="text-base font-semibold">
          Avisos
        </h2>
        <p className="text-sm text-muted-foreground">
          Recibe en este dispositivo los avisos del taller, aunque la app esté cerrada.
        </p>
      </div>

      {device.ready ? (
        <div className="space-y-3">
          {state === 'subscribed' ? (
            <p className="flex items-center gap-2 text-sm text-success">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Los avisos están activados en este dispositivo.
            </p>
          ) : null}

          {blockedMessage ? (
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {blockedMessage}
            </p>
          ) : null}

          {state === 'ios-needs-install' && onShowInstallSteps ? (
            <Button variant="outline" onClick={onShowInstallSteps}>
              <Smartphone aria-hidden="true" />
              Ver cómo instalarla
            </Button>
          ) : null}

          {state === 'default' || state === 'granted-unsubscribed' ? (
            <Button onClick={() => void handleEnable()} disabled={enabling}>
              <BellRing aria-hidden="true" />
              {enabling ? 'Activando…' : 'Activar avisos'}
            </Button>
          ) : null}

          {enableError ? (
            <p className="text-sm text-destructive" role="alert">
              {enableError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-2 border-t pt-4">
        <h3 className="text-sm font-semibold">Qué avisos recibir</h3>
        <p className="text-sm text-muted-foreground">Se aplica a todos tus dispositivos.</p>
        {preferencesQuery.isError ? (
          <p className="text-sm text-destructive" role="alert">
            {pushErrorMessage(preferencesQuery.error, 'preferences')}
          </p>
        ) : null}
        <ul className="divide-y">
          {preferences.map((preference) => {
            const copy = PUSH_KIND_COPY[preference.kind]
            if (!copy) return null
            const id = `push-kind-${preference.kind}`
            return (
              <li key={preference.kind} className="flex min-h-11 items-center justify-between gap-3 py-2">
                <label htmlFor={id} className="min-w-0 cursor-pointer">
                  <span className="block text-sm font-medium">{copy.label}</span>
                  <span className="block text-sm text-muted-foreground">{copy.description}</span>
                </label>
                <Switch
                  id={id}
                  checked={preference.enabled}
                  disabled={pendingKind === preference.kind}
                  onCheckedChange={(enabled) => preferenceMutation.mutate({ kind: preference.kind, enabled })}
                />
              </li>
            )
          })}
        </ul>
        {preferenceMutation.isError ? (
          <p className="text-sm text-destructive" role="alert">
            {pushErrorMessage(preferenceMutation.error, 'preferences')}
          </p>
        ) : null}
      </div>

      <div className="space-y-2 border-t pt-4">
        <Button variant="outline" onClick={() => testMutation.mutate()} disabled={testMutation.isPending}>
          <Send aria-hidden="true" />
          {testMutation.isPending ? 'Enviando…' : 'Enviar aviso de prueba'}
        </Button>
        {testMutation.isError ? (
          <p className="text-sm text-destructive" role="alert">
            {pushErrorMessage(testMutation.error, 'test')}
          </p>
        ) : null}
      </div>
    </section>
  )
}
