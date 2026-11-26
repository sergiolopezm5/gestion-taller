export type Paged<T> = { items: T[]; page: number; pageSize: number; total: number }

export type ListFiltersBase = { search?: string; status?: string; page: number; pageSize: number }

export function toQuery(filters: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  return params.toString()
}
