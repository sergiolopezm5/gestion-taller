/**
 * Motor de capacidad puro (sin base de datos): trabaja con intervalos en
 * milisegundos UTC. El servicio construye los "recursos" (mecánicos, elevadores
 * o puestos genéricos) y la demanda; aquí se calcula ocupación y huecos.
 *
 * Modelo: cada recurso tiene su horario de trabajo. La demanda puede ser
 * explícita (un trabajo asignado a un mecánico/elevador concreto) o flotante
 * (necesita "un recurso cualquiera"). Ninguna demanda se descarta nunca: si no
 * cabe, el tramo queda sobrecargado (y así se informa), en vez de parecer libre.
 */

export type Interval = { start: number; end: number };
export type LaneKind = 'POOL' | 'MECHANIC' | 'BAY';

/** Qué hacer con un trabajo que no cabe entero antes de un descanso. */
export type BreakPolicy = 'MOVE_TO_NEXT_SPAN' | 'SPLIT_ACROSS_BREAK';

export type Lane = {
  id: string;
  kind: LaneKind;
  name: string;
  color?: string | null;
  /** Tramos de trabajo del día, ordenados y sin solapes. */
  working: Interval[];
  /** 0..1: parte productiva de las horas (solo afecta a la capacidad mostrada). */
  productivity: number;
};

/** Recursos de un tipo (mecánicos, elevadores o puestos) con su demanda. */
export type ResourceSet = {
  lanes: Lane[];
  /** Recursos intercambiables (puestos genéricos): da igual cuál se use. */
  pooled: boolean;
  /** Demanda asignada a un recurso concreto (una entrada por trabajo, sin fusionar). */
  explicit: Map<string, Interval[]>;
  /** Demanda que necesita un recurso cualquiera (una entrada por trabajo). */
  floating: Interval[];
};

export type ProfileStep = {
  start: number;
  end: number;
  /** Recursos que trabajan en el tramo. */
  working: number;
  /** Recursos que trabajan y no tienen trabajo asignado en el tramo. */
  freeLaneIds: string[];
  /** Trabajos flotantes activos en el tramo. */
  floating: number;
  /** Recursos libres tras cubrir la demanda flotante (negativo = sobrecarga). */
  free: number;
  /** Recursos con dos o más trabajos asignados a la vez. */
  doubleBookedLaneIds: string[];
};

export type FitCandidate = {
  start: number;
  end: number;
  laneId: string;
  bayId: string | null;
  /** Tramos de trabajo efectivo (más de uno si continúa tras un descanso). */
  segments: Interval[];
  crossesBreak: boolean;
  /** Hueco libre en el que empieza la propuesta. */
  gapStart?: number;
  gapEnd?: number;
};

const MINUTE = 60_000;

export function normalize(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const interval of sorted) {
    const last = out[out.length - 1];
    if (last && interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end);
    } else {
      out.push({ ...interval });
    }
  }
  return out;
}

export function subtract(base: Interval[], remove: Interval[]): Interval[] {
  let result = normalize(base);
  for (const r of normalize(remove)) {
    const next: Interval[] = [];
    for (const b of result) {
      if (r.end <= b.start || r.start >= b.end) {
        next.push(b);
        continue;
      }
      if (r.start > b.start) next.push({ start: b.start, end: r.start });
      if (r.end < b.end) next.push({ start: r.end, end: b.end });
    }
    result = next;
  }
  return result;
}

export function intersect(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const x of a) {
    for (const y of b) {
      const start = Math.max(x.start, y.start);
      const end = Math.min(x.end, y.end);
      if (end > start) out.push({ start, end });
    }
  }
  return normalize(out);
}

export function totalMs(intervals: Interval[]): number {
  return intervals.reduce((sum, i) => sum + Math.max(0, i.end - i.start), 0);
}

export function overlaps(interval: Interval, list: Interval[]): boolean {
  return list.some((i) => interval.start < i.end && i.start < interval.end);
}

/** ¿El intervalo cabe entero dentro de alguno de la lista (normalizada)? */
export function containedIn(interval: Interval, list: Interval[]): boolean {
  return list.some((i) => i.start <= interval.start && interval.end <= i.end);
}

/**
 * Partes de un intervalo de reloj fuera del horario: lo anterior al primer
 * tramo trabajado y lo posterior al último. Lo que queda entre dos tramos
 * trabajados es un descanso ("pausa"), no "fuera de horario".
 */
export function outsideParts(clock: Interval, working: Interval[]): Interval[] {
  const covered = intersect([clock], working);
  if (covered.length === 0)
    return clock.end > clock.start ? [{ ...clock }] : [];
  const out: Interval[] = [];
  if (covered[0].start > clock.start)
    out.push({ start: clock.start, end: covered[0].start });
  const last = covered[covered.length - 1];
  if (last.end < clock.end) out.push({ start: last.end, end: clock.end });
  return out;
}

/** Descansos que un intervalo de reloj atraviesa (huecos entre tramos trabajados). */
export function pauses(clock: Interval, working: Interval[]): Interval[] {
  const covered = intersect([clock], working);
  const out: Interval[] = [];
  for (let i = 1; i < covered.length; i++) {
    out.push({ start: covered[i - 1].end, end: covered[i].start });
  }
  return out;
}

function laneWorksAt(lane: Lane, t: number) {
  return lane.working.some((i) => i.start <= t && t < i.end);
}

function countCovering(list: Interval[], t: number) {
  let count = 0;
  for (const i of list) if (i.start <= t && t < i.end) count++;
  return count;
}

/**
 * Perfil de ocupación por barrido: divide el día en tramos elementales (en cada
 * cambio de horario o de demanda) y calcula en cada uno qué recursos trabajan,
 * cuáles están libres y cuánta demanda flotante hay. Nada se descarta.
 */
export function occupancyProfile(
  set: ResourceSet,
  range?: Interval,
): ProfileStep[] {
  const points = new Set<number>();
  const add = (i: Interval) => {
    points.add(i.start);
    points.add(i.end);
  };
  for (const lane of set.lanes) lane.working.forEach(add);
  for (const list of set.explicit.values()) list.forEach(add);
  set.floating.forEach(add);
  if (range) {
    points.add(range.start);
    points.add(range.end);
  }
  let sorted = [...points].sort((a, b) => a - b);
  if (range) sorted = sorted.filter((t) => t >= range.start && t <= range.end);

  const steps: ProfileStep[] = [];
  for (let k = 0; k + 1 < sorted.length; k++) {
    const start = sorted[k];
    const end = sorted[k + 1];
    if (end <= start) continue;
    const workingLanes = set.lanes.filter((lane) => laneWorksAt(lane, start));
    const freeLaneIds: string[] = [];
    const doubleBookedLaneIds: string[] = [];
    for (const lane of set.lanes) {
      const assigned = countCovering(set.explicit.get(lane.id) ?? [], start);
      if (assigned >= 2) doubleBookedLaneIds.push(lane.id);
      if (assigned === 0 && laneWorksAt(lane, start)) freeLaneIds.push(lane.id);
    }
    const floating = countCovering(set.floating, start);
    const step: ProfileStep = {
      start,
      end,
      working: workingLanes.length,
      freeLaneIds,
      floating,
      free: freeLaneIds.length - floating,
      doubleBookedLaneIds,
    };
    const last = steps[steps.length - 1];
    if (last && last.end === start && sameStep(last, step)) last.end = end;
    else steps.push(step);
  }
  return steps;
}

function sameStep(a: ProfileStep, b: ProfileStep) {
  return (
    a.working === b.working &&
    a.floating === b.floating &&
    a.free === b.free &&
    a.freeLaneIds.join() === b.freeLaneIds.join() &&
    a.doubleBookedLaneIds.join() === b.doubleBookedLaneIds.join()
  );
}

/**
 * Tiempo libre: tramos donde queda al menos un recurso libre. Con `laneId`
 * (recursos no intercambiables), además ese recurso concreto debe estar libre.
 */
export function freeIntervals(
  steps: ProfileStep[],
  laneId?: string | null,
): Interval[] {
  return normalize(
    steps
      .filter((s) => s.free >= 1 && (!laneId || s.freeLaneIds.includes(laneId)))
      .map((s) => ({ start: s.start, end: s.end })),
  );
}

export type OverbookedRange = Interval & { demand: number; capacity: number };

/** Tramos con más trabajo que recursos (o un recurso con dos trabajos a la vez). */
export function overbookedRanges(steps: ProfileStep[]): OverbookedRange[] {
  const out: OverbookedRange[] = [];
  for (const s of steps) {
    const excess = Math.max(0, -s.free) + s.doubleBookedLaneIds.length;
    if (excess <= 0) continue;
    const capacity = s.working;
    const demand = capacity - s.free + s.doubleBookedLaneIds.length;
    const last = out[out.length - 1];
    if (
      last &&
      last.end === s.start &&
      last.demand === demand &&
      last.capacity === capacity
    )
      last.end = s.end;
    else out.push({ start: s.start, end: s.end, demand, capacity });
  }
  return out;
}

/** Minutos de exceso (cada recurso de más cuenta su duración). */
export function overbookedMs(steps: ProfileStep[]): number {
  return steps.reduce(
    (sum, s) =>
      sum +
      (s.end - s.start) * (Math.max(0, -s.free) + s.doubleBookedLaneIds.length),
    0,
  );
}

/**
 * Recorre el horario desde `start` sumando solo tiempo de trabajo (salta
 * descansos). Devuelve los tramos usados o null si no cabe en el día.
 */
export function walkWorkingTime(
  working: Interval[],
  start: number,
  durationMs: number,
): Interval[] | null {
  let remaining = durationMs;
  const segments: Interval[] = [];
  for (const interval of working) {
    if (interval.end <= start) continue;
    const segStart = Math.max(start, interval.start);
    if (segments.length === 0 && segStart !== start) return null; // debe empezar dentro de un tramo
    const take = Math.min(remaining, interval.end - segStart);
    segments.push({ start: segStart, end: segStart + take });
    remaining -= take;
    if (remaining <= 0) return segments;
  }
  return null;
}

export function longestSpanMs(working: Interval[]) {
  return working.reduce((max, i) => Math.max(max, i.end - i.start), 0);
}

/**
 * Tramos que ocuparía un trabajo que empieza en `start`, según la política del
 * descanso. Con MOVE_TO_NEXT_SPAN debe caber entero en un tramo (solo los
 * trabajos más largos que cualquier tramo continúan tras el descanso). Nunca
 * pasa al día siguiente.
 */
export function placeJob(
  working: Interval[],
  start: number,
  durationMs: number,
  policy: BreakPolicy,
): Interval[] | null {
  const span = working.find((s) => s.start <= start && start < s.end);
  if (!span) return null;
  if (policy === 'MOVE_TO_NEXT_SPAN' && durationMs <= longestSpanMs(working)) {
    return start + durationMs <= span.end
      ? [{ start, end: start + durationMs }]
      : null;
  }
  return walkWorkingTime(working, start, durationMs);
}

export type FindFitsInput = {
  durationMs: number;
  /** No proponer huecos antes de este instante. */
  earliest: number;
  stepMs: number;
  limit: number;
  breakPolicy: BreakPolicy;
  primary: ResourceSet;
  primaryProfile?: ProfileStep[];
  /** Limita los recursos candidatos (p. ej. un mecánico concreto). */
  laneIds?: string[] | null;
  /** Si se indica, además del recurso principal hace falta un elevador libre. */
  bays?: ResourceSet | null;
  baysProfile?: ProfileStep[];
  preferredLaneId?: string | null;
  /** Restringe la hora de inicio a una franja (p. ej. mañana / tarde o un hueco). */
  window?: Interval | null;
  /** none: todas · start: una por hora de inicio · gap: una por hueco libre. */
  distinct?: 'none' | 'start' | 'gap';
};

export function findFits(input: FindFitsInput): FitCandidate[] {
  const profile = input.primaryProfile ?? occupancyProfile(input.primary);
  const baysProfile = input.bays
    ? (input.baysProfile ?? occupancyProfile(input.bays))
    : null;
  const pooled = input.primary.pooled;
  const lanes = pooled
    ? input.primary.lanes.slice(0, 1)
    : input.primary.lanes.filter(
        (lane) => !input.laneIds || input.laneIds.includes(lane.id),
      );
  const laneLoad = new Map(
    input.primary.lanes.map((lane) => [
      lane.id,
      totalMs(input.primary.explicit.get(lane.id) ?? []),
    ]),
  );
  const bayFree = new Map(
    (input.bays?.lanes ?? []).map((bay) => [
      bay.id,
      freeIntervals(baysProfile ?? [], bay.id),
    ]),
  );
  const aggregateFree = freeIntervals(profile);

  const results: FitCandidate[] = [];
  for (const lane of lanes) {
    const laneFree = freeIntervals(profile, pooled ? null : lane.id);
    for (const span of lane.working) {
      let t = Math.max(
        span.start,
        roundUp(input.earliest, input.stepMs, span.start),
      );
      for (; t < span.end; t += input.stepMs) {
        if (input.window && (t < input.window.start || t >= input.window.end))
          continue;
        const segments = placeJob(
          lane.working,
          t,
          input.durationMs,
          input.breakPolicy,
        );
        if (!segments) break; // a partir de aquí tampoco cabe
        if (!segments.every((segment) => containedIn(segment, laneFree)))
          continue;
        let bayId: string | null = null;
        if (input.bays) {
          const bay = input.bays.lanes.find((b) =>
            segments.every((segment) =>
              containedIn(segment, bayFree.get(b.id) ?? []),
            ),
          );
          if (!bay) continue;
          bayId = bay.id;
        }
        const gap = aggregateFree.find((g) => g.start <= t && t < g.end);
        results.push({
          start: t,
          end: segments[segments.length - 1].end,
          laneId: lane.id,
          bayId,
          segments,
          crossesBreak: segments.length > 1,
          gapStart: gap?.start,
          gapEnd: gap?.end,
        });
      }
    }
  }

  results.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    const aPreferred = a.laneId === input.preferredLaneId ? 0 : 1;
    const bPreferred = b.laneId === input.preferredLaneId ? 0 : 1;
    if (aPreferred !== bPreferred) return aPreferred - bPreferred;
    return (laneLoad.get(a.laneId) ?? 0) - (laneLoad.get(b.laneId) ?? 0);
  });

  const distinct = input.distinct ?? 'none';
  if (distinct === 'none') return results.slice(0, input.limit);
  const seen = new Set<string>();
  const out: FitCandidate[] = [];
  for (const candidate of results) {
    const key =
      distinct === 'start'
        ? String(candidate.start)
        : `${candidate.gapStart ?? candidate.start}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
    if (out.length >= input.limit) break;
  }
  return out;
}

/**
 * Reparto de la demanda flotante entre puestos genéricos, solo para dibujar
 * cada puesto (la disponibilidad se calcula con el perfil de ocupación). Lo que
 * no cabe en ningún puesto libre se asigna al menos cargado: nunca se pierde.
 */
export function colorPoolDemand(lanes: Lane[], demand: Interval[]) {
  const busy = new Map<string, Interval[]>(lanes.map((lane) => [lane.id, []]));
  for (const interval of [...demand].sort((a, b) => a.start - b.start)) {
    const free = lanes.find((lane) => !overlaps(interval, busy.get(lane.id)!));
    const lane =
      free ??
      [...lanes].sort(
        (a, b) => totalMs(busy.get(a.id)!) - totalMs(busy.get(b.id)!),
      )[0];
    if (lane) busy.get(lane.id)!.push(interval);
  }
  return busy;
}

function roundUp(value: number, step: number, anchor: number) {
  if (value <= anchor) return anchor;
  return anchor + Math.ceil((value - anchor) / step) * step;
}

export function msToMinutes(ms: number) {
  return Math.round(ms / MINUTE);
}
