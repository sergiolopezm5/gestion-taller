import type { ReactNode } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'

export type DataColumn<T> = {
  header: string
  cell: (row: T) => ReactNode
  /** Columna que hace de título de la tarjeta en móvil. */
  primary?: boolean
}

/** Tabla en escritorio y tarjetas en móvil, con las mismas columnas. */
export function DataList<T>({
  rows,
  columns,
  getKey,
}: {
  rows: T[]
  columns: DataColumn<T>[]
  getKey: (row: T) => string
}) {
  const isMobile = useIsMobile()

  if (isMobile) {
    const primary = columns.find((column) => column.primary) ?? columns[0]
    const rest = columns.filter((column) => column !== primary)
    return (
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={getKey(row)} className="space-y-2 rounded-surface border bg-card p-3 shadow-card">
            <div className="font-medium">{primary.cell(row)}</div>
            <dl className="space-y-1 text-sm">
              {rest.map((column) => (
                <div key={column.header} className="flex flex-wrap items-center gap-x-2">
                  <dt className="text-muted-foreground">{column.header}</dt>
                  <dd className="min-w-0 break-words">{column.cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="overflow-x-auto rounded-surface border bg-card">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column.header}>{column.header}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={getKey(row)}>
              {columns.map((column) => (
                <TableCell key={column.header} className={column.primary ? 'font-medium' : undefined}>
                  {column.cell(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
