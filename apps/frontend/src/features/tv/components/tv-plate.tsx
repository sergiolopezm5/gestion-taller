/** Matrícula española actual ("1234ABC" → "1234 ABC"); las demás, tal cual. */
function formatPlate(plate: string) {
  const clean = plate.replace(/[\s-]/g, '').toUpperCase()
  const modern = clean.match(/^(\d{4})([A-Z]{3})$/)
  return modern ? `${modern[1]} ${modern[2]}` : plate.toUpperCase()
}

/** Matrícula en texto grande: lo primero que se busca de lejos. */
export function TvPlate({ plate, className }: { plate: string | null; className?: string }) {
  if (!plate) return <span className={`tv-plate tv-plate--missing ${className ?? ''}`}>Sin matrícula</span>
  return <span className={`tv-plate ${className ?? ''}`}>{formatPlate(plate)}</span>
}
