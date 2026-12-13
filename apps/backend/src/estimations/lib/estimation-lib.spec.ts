import { parseAiJobs } from '../providers/ai-estimator.provider';
import { HistoryCase, historyStatsFor } from './history-stats';
import {
  estimateFingerprint,
  jobSimilarity,
  jobTokens,
  normalizeJobName,
  requiresLiftByRule,
  sanitizeForAi,
} from './job-text';

const vehicle = {
  brand: 'Seat',
  model: 'León',
  year: 2018,
  engine: '1.6 TDI',
  fuel: 'DIESEL',
  km: null,
};

function cases(
  minutes: number[],
  overrides: Partial<HistoryCase> = {},
): HistoryCase[] {
  return minutes.map((workedMinutes) => ({
    name: 'Cambio de pastillas de freno delanteras',
    serviceTemplateId: null,
    workedMinutes,
    brand: 'Seat',
    model: 'Leon',
    engine: '1.6 TDI',
    ...overrides,
  }));
}

describe('job text helpers', () => {
  it('treats wording variants as the same job', () => {
    expect(normalizeJobName('Cambio de las pastillas delanteras')).toBe(
      normalizeJobName('cambiar pastilla delantera'),
    );
    expect(
      jobSimilarity(
        jobTokens('Pastillas freno delanteras'),
        jobTokens('cambio pastillas de freno delanteras'),
      ),
    ).toBe(1);
  });

  it('removes plates, phones and emails before sending text to the AI', () => {
    const text = sanitizeForAi(
      'Golf 1234 BCD, llamar a Juan 612 345 678 o juan@mail.com',
    );
    expect(text).not.toMatch(/1234|612|juan@/);
    expect(text).toContain('[matrícula]');
  });

  it('fingerprint ignores wording and year inside the same 5-year bucket', () => {
    expect(estimateFingerprint('Cambio de aceite', vehicle)).toBe(
      estimateFingerprint('aceite', { ...vehicle, year: 2016 }),
    );
    expect(estimateFingerprint('Cambio de aceite', vehicle)).not.toBe(
      estimateFingerprint('aceite', { ...vehicle, model: 'Ibiza' }),
    );
  });

  it('detects jobs that usually need a lift', () => {
    expect(requiresLiftByRule('Sustituir embrague')).toBe(true);
    expect(requiresLiftByRule('Diagnosis luz de motor')).toBe(false);
  });
});

describe('historyStatsFor', () => {
  it('uses the most specific vehicle level with enough cases', () => {
    const stats = historyStatsFor({ name: 'Pastillas delanteras' }, vehicle, [
      ...cases([60, 70, 80, 75, 65, 70, 72, 68]),
      ...cases([200, 210, 190], { brand: 'BMW', model: 'X5', engine: null }),
    ]);
    expect(stats).toMatchObject({
      level: 'ENGINE',
      cases: 8,
      confidence: 'high',
    });
    expect(stats!.medianMinutes).toBeGreaterThanOrEqual(68);
    expect(stats!.medianMinutes).toBeLessThanOrEqual(72);
  });

  it('falls back to any vehicle and drops forgotten timers', () => {
    const stats = historyStatsFor(
      { name: 'pastillas freno delanteras' },
      { ...vehicle, brand: 'Kia', model: 'Ceed' },
      [...cases([60, 62, 58, 61, 900])],
    );
    expect(stats).toMatchObject({
      level: 'ANY',
      cases: 4,
      confidence: 'medium',
    });
    expect(stats!.p75Minutes).toBeLessThan(100);
  });

  it('returns null when nothing similar was done before', () => {
    expect(
      historyStatsFor(
        { name: 'Cambiar embrague' },
        vehicle,
        cases([60, 70, 80]),
      ),
    ).toBeNull();
  });
});

describe('parseAiJobs', () => {
  it('accepts fenced JSON and discards unknown ids or absurd values', () => {
    const text =
      '```json\n{"jobs":[{"id":"j1","minutes":95,"confidence":"high","requiresBay":true,"assumptions":"x"},{"id":"j9","minutes":10},{"id":"j2","minutes":-3}]}\n```';
    expect(parseAiJobs(text, ['j1', 'j2'])).toEqual([
      {
        id: 'j1',
        minutes: 95,
        confidence: 'high',
        requiresBay: true,
        assumptions: 'x',
      },
    ]);
  });
});
