/** "2026-11-26" (campo date, hora local) → ISO del inicio de ese día. */
export function startOfDayIso(value: string): string | undefined {
  if (!value) return undefined
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

/** "2026-11-26" (campo date, hora local) → ISO del último instante de ese día. */
export function endOfDayIso(value: string): string | undefined {
  if (!value) return undefined
  const date = new Date(`${value}T23:59:59.999`)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}
