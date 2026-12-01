import { AiProviderError } from '../../ai/ai.types';
import { VehicleProfile } from './job-text';

/** Lo único que sale hacia la IA: trabajo y datos técnicos del vehículo. */
export type AiEstimateInput = {
  vehicle: VehicleProfile;
  jobs: Array<{ id: string; name: string; description: string }>;
  /** Tiempos reales del propio taller como referencia. */
  references: Array<{ job: string; medianMinutes: number; cases: number }>;
};

export type AiJobEstimate = {
  id: string;
  minutes: number;
  confidence: 'high' | 'medium' | 'low';
  requiresBay: boolean;
  assumptions: string;
};

export const AI_SYSTEM_PROMPT = [
  'Eres un jefe de taller mecánico con 25 años de experiencia en España.',
  'Estimas el tiempo REAL de mano de obra (no el baremo de facturación) que tarda un mecánico con experiencia',
  'en hacer cada trabajo en el vehículo indicado, incluyendo desmontaje, montaje y prueba.',
  'Indica también si el trabajo necesita elevar el vehículo (elevador o foso).',
  'Si el taller aporta tiempos reales de referencia, dales más peso que a tu propia estimación.',
  'Responde SOLO con JSON válido con esta forma:',
  '{"jobs":[{"id":"<id>","minutes":<entero>,"confidence":"high|medium|low","requiresBay":<true|false>,"assumptions":"<máx. 120 caracteres>"}]}',
].join(' ');

export function buildUserPrompt(input: AiEstimateInput) {
  const v = input.vehicle;
  const vehicle = [
    v.brand && `marca: ${v.brand}`,
    v.model && `modelo: ${v.model}`,
    v.year && `año: ${v.year}`,
    v.engine && `motor: ${v.engine}`,
    v.fuel && `combustible: ${v.fuel}`,
    v.km && `km: ${v.km}`,
  ]
    .filter(Boolean)
    .join(', ');
  const lines = [
    `Vehículo: ${vehicle || 'desconocido (turismo genérico)'}.`,
    'Trabajos:',
    ...input.jobs.map(
      (job) =>
        `- id ${job.id}: ${job.name}${job.description ? ` (${job.description})` : ''}`,
    ),
  ];
  if (input.references.length) {
    lines.push('Tiempos reales del taller en trabajos parecidos (mediana):');
    for (const ref of input.references)
      lines.push(`- ${ref.job}: ${ref.medianMinutes} min (${ref.cases} casos)`);
  }
  return lines.join('\n');
}

/** Extrae y valida el JSON que devuelve el modelo (tolera ```json …```). */
export function parseAiJobs(
  text: string,
  expectedIds: string[],
): AiJobEstimate[] {
  const cleaned = text
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start)
    throw new AiProviderError('La IA no devolvió JSON', 'BAD_RESPONSE');
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw new AiProviderError(
      'La IA devolvió un JSON no válido',
      'BAD_RESPONSE',
    );
  }
  const jobs = (parsed as { jobs?: unknown }).jobs;
  if (!Array.isArray(jobs))
    throw new AiProviderError(
      'La respuesta de la IA no trae trabajos',
      'BAD_RESPONSE',
    );

  const allowed = new Set(expectedIds);
  const out: AiJobEstimate[] = [];
  for (const raw of jobs as Array<Record<string, unknown>>) {
    const id = String(raw?.id ?? '');
    const minutes = Math.round(Number(raw?.minutes));
    if (
      !allowed.has(id) ||
      !Number.isFinite(minutes) ||
      minutes < 5 ||
      minutes > 60 * 40
    )
      continue;
    const confidence =
      raw.confidence === 'high' || raw.confidence === 'low'
        ? raw.confidence
        : 'medium';
    out.push({
      id,
      minutes,
      confidence,
      requiresBay: raw.requiresBay === true,
      assumptions: String(raw.assumptions ?? '').slice(0, 200),
    });
  }
  return out;
}
