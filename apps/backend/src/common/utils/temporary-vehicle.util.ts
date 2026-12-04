/** Normaliza marca/modelo del vehículo temporal: recorta y deja vacío como null (sin mayúsculas). */
export function normalizeTempText(
  value: string | null | undefined,
): string | null {
  const text = value?.trim();
  return text ? text : null;
}

/** "Seat Ibiza" | "Seat" | "Ibiza" | null a partir de la marca y el modelo temporales. */
export function temporaryVehicleLabel(
  brand: string | null | undefined,
  model: string | null | undefined,
): string | null {
  const text = [normalizeTempText(brand), normalizeTempText(model)]
    .filter((p): p is string => !!p)
    .join(' ');
  return text || null;
}
