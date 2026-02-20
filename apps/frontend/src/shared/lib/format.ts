export function formatDate(value: string) {
  return new Date(value).toLocaleString()
}

export function formatMinutes(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return `${h}h ${m}min`
}
