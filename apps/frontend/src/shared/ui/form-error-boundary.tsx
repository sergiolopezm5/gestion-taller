import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Props = { children: ReactNode }
type State = { error: Error | null }

/**
 * Un error de render dentro de un formulario se queda en el modal: no sustituye la página por
 * `RouteErrorPage`. El estado del formulario suele vivir por encima (T-0079), así que «Reintentar»
 * vuelve a pintarlo con lo que ya se había escrito.
 */
export class FormErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Error en el formulario', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div
        role="alert"
        className="space-y-3 rounded-control border border-destructive/30 bg-destructive/5 p-4 text-sm"
      >
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium text-destructive">Algo ha fallado en este formulario</p>
            <p className="text-muted-foreground">
              Lo que habías escrito no se ha enviado. Pulsa «Reintentar» para volver al formulario.
            </p>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => this.setState({ error: null })}>
          Reintentar
        </Button>
      </div>
    )
  }
}
