import { Button } from '@/components/ui/button'

export function Pagination({
  page,
  pageSize,
  total,
  noun,
  busy,
  onPageChange,
}: {
  page: number
  pageSize: number
  total: number
  noun: string
  busy?: boolean
  onPageChange: (page: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <nav aria-label="Paginación" className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">
        Página {page} de {totalPages} · {total} {noun}
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" disabled={page <= 1 || busy} onClick={() => onPageChange(page - 1)}>
          Anterior
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={page >= totalPages || busy}
          onClick={() => onPageChange(page + 1)}
        >
          Siguiente
        </Button>
      </div>
    </nav>
  )
}
