import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { getErrorMessage } from '@/shared/api/http-client'
import { ErrorState, LoadingState } from '@/shared/ui/states'

/** Carga y error de una consulta; si hay datos, pinta los hijos. */
export function QueryBoundary({
  query,
  children,
}: {
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  children: ReactNode
}) {
  if (query.isPending) return <LoadingState />
  if (query.isError) {
    return (
      <ErrorState
        message={getErrorMessage(query.error)}
        action={
          <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        }
      />
    )
  }
  return <>{children}</>
}
