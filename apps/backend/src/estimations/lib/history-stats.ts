import {
  jobSimilarity,
  jobTokens,
  normalizeLabel,
  VehicleProfile,
} from './job-text';

/** Un trabajo terminado con su tiempo real (cronómetros). */
export type HistoryCase = {
  name: string;
  serviceTemplateId: string | null;
  workedMinutes: number;
  brand: string | null;
  model: string | null;
  engine: string | null;
};

export type HistoryLevel = 'ENGINE' | 'MODEL' | 'BRAND' | 'ANY';

export type HistoryStats = {
  cases: number;
  medianMinutes: number;
  p75Minutes: number;
  level: HistoryLevel;
  confidence: 'high' | 'medium' | 'low';
};

/** Parecido mínimo para considerar que dos nombres son el mismo trabajo. */
const SIMILARITY_THRESHOLD = 0.6;
/** Casos mínimos para quedarse en un nivel concreto de vehículo. */
const MIN_CASES_PER_LEVEL = 3;

export function percentile(sorted: number[], p: number) {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  return Math.round(sorted[low] + (sorted[high] - sorted[low]) * (index - low));
}

/** Quita valores absurdos (cronómetros olvidados) con el rango intercuartílico. */
function withoutOutliers(values: number[]) {
  if (values.length < 5) return values;
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = percentile(sorted, 0.25);
  const q3 = percentile(sorted, 0.75);
  const fence = (q3 - q1) * 1.5;
  return sorted.filter((value) => value >= q1 - fence && value <= q3 + fence);
}

function sameText(a: string | null, b: string | null) {
  const left = normalizeLabel(a);
  const right = normalizeLabel(b);
  return Boolean(
    left &&
    right &&
    (left === right || left.includes(right) || right.includes(left)),
  );
}

/**
 * Tiempos reales de trabajos parecidos. Se baja de nivel (mismo motor → mismo
 * modelo → misma marca → cualquier vehículo) hasta tener casos suficientes.
 */
export function historyStatsFor(
  job: { name: string; serviceTemplateId?: string | null },
  vehicle: VehicleProfile,
  cases: HistoryCase[],
): HistoryStats | null {
  const tokens = jobTokens(job.name);
  const matching = cases.filter((item) => {
    if (item.workedMinutes <= 0) return false;
    if (
      job.serviceTemplateId &&
      item.serviceTemplateId === job.serviceTemplateId
    )
      return true;
    return jobSimilarity(tokens, jobTokens(item.name)) >= SIMILARITY_THRESHOLD;
  });
  if (matching.length === 0) return null;

  const levels: Array<{
    level: HistoryLevel;
    filter: (item: HistoryCase) => boolean;
  }> = [
    {
      level: 'ENGINE',
      filter: (item) =>
        Boolean(vehicle.engine) &&
        sameText(item.brand, vehicle.brand) &&
        sameText(item.model, vehicle.model) &&
        sameText(item.engine, vehicle.engine),
    },
    {
      level: 'MODEL',
      filter: (item) =>
        sameText(item.brand, vehicle.brand) &&
        sameText(item.model, vehicle.model),
    },
    { level: 'BRAND', filter: (item) => sameText(item.brand, vehicle.brand) },
    { level: 'ANY', filter: () => true },
  ];

  for (const { level, filter } of levels) {
    const subset = matching.filter(filter);
    if (subset.length < MIN_CASES_PER_LEVEL && level !== 'ANY') continue;
    const values = withoutOutliers(
      subset.map((item) => item.workedMinutes),
    ).sort((a, b) => a - b);
    if (values.length === 0) continue;
    const specific = level === 'ENGINE' || level === 'MODEL';
    const confidence: HistoryStats['confidence'] =
      values.length >= 8 && specific
        ? 'high'
        : values.length >= MIN_CASES_PER_LEVEL
          ? 'medium'
          : 'low';
    // Con pocos casos se cae a "cualquier vehículo", pero si todos son del mismo
    // modelo o marca se dice así (es más útil para quien lo lee).
    const label =
      level !== 'ANY'
        ? level
        : (levels
            .slice(0, 3)
            .find((candidate) => subset.every(candidate.filter))?.level ??
          'ANY');
    return {
      cases: values.length,
      medianMinutes: percentile(values, 0.5),
      p75Minutes: percentile(values, 0.75),
      level: label,
      confidence,
    };
  }
  return null;
}
