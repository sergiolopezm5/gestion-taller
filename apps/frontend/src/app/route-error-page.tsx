import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'

function errorMessage(error: unknown) {
  if (isRouteErrorResponse(error)) return `${error.status} ${error.statusText}`
  if (error instanceof Error) return error.message
  return 'Error desconocido'
}

/** Pantalla de error de una página: no tumba la aplicación entera. */
export function RouteErrorPage() {
  const error = useRouteError()
  const navigate = useNavigate()

  return (
    <div className="flex min-h-[60vh] flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4 rounded-surface border bg-card p-6 text-center shadow-card">
        <AlertTriangle className="mx-auto h-8 w-8 text-warning" aria-hidden="true" />
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Esta pantalla ha fallado</h1>
          <p className="text-sm text-muted-foreground">
            El resto de la aplicación sigue funcionando. Puedes volver atrás o recargar.
          </p>
        </div>
        <p className="break-words rounded-control bg-muted px-3 py-2 text-left font-mono text-xs text-muted-foreground">
          {errorMessage(error)}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="outline" onClick={() => navigate(-1)}>
            Volver
          </Button>
          {/* Navegación completa (no de la SPA): pasa por el proxy, que lleva a HTTPS si la pantalla (p. ej. la TV)
              se abrió por HTTP. Una navegación interna dejaría el login en http:// (T-0021). */}
          <Button type="button" variant="outline" onClick={() => window.location.assign('/dashboard')}>
            Ir al inicio
          </Button>
          <Button type="button" onClick={() => window.location.reload()}>
            Recargar
          </Button>
        </div>
      </div>
    </div>
  )
}
