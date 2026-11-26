import { useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'

export type FilterOption = { value: string; label: string }

/** Búsqueda por texto (se aplica al enviar) y filtro por estado. */
export function ListFilters({
  searchLabel,
  search,
  onSearchChange,
  status,
  onStatusChange,
  statusOptions,
  extra,
}: {
  searchLabel: string
  search: string
  onSearchChange: (value: string) => void
  status: string
  onStatusChange: (value: string) => void
  statusOptions: FilterOption[]
  extra?: ReactNode
}) {
  const [draft, setDraft] = useState(search)

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSearchChange(draft.trim())
  }

  return (
    <form onSubmit={onSubmit} role="search" className="flex min-w-0 flex-wrap items-center gap-2">
      <Input
        aria-label={searchLabel}
        placeholder={searchLabel}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        className="w-full sm:w-64"
      />
      <Select
        aria-label="Estado"
        value={status}
        onChange={(event) => onStatusChange(event.target.value)}
        className="w-full sm:w-48"
      >
        <option value="">Todos los estados</option>
        {statusOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      {extra}
      <Button type="submit" variant="outline">
        Buscar
      </Button>
    </form>
  )
}
