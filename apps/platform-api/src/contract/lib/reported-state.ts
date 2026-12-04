import { HeartbeatDto } from '../dto/heartbeat.dto';

/**
 * `Instance.lastReportedState`: se reconstruye campo a campo desde el DTO ya validado. Nunca se
 * guarda el cuerpo tal cual: solo lo que aquí se nombra, con valores de enums, enteros acotados o
 * fechas normalizadas.
 */
export function buildReportedState(
  dto: HeartbeatDto,
  now: Date,
  previous?: { seq?: unknown; iat?: unknown } | null,
  /** Lo máximo creíble: el último `seq` emitido y la hora de la plataforma + tolerancia. */
  limits?: { maxSeq: number; maxIat: number },
) {
  const state: Record<string, unknown> = { reportedAt: now.toISOString() };
  if (dto.contractVersion !== undefined)
    state.contractVersion = dto.contractVersion;
  if (dto.appVersion !== undefined) state.appVersion = dto.appVersion;
  if (dto.mode !== undefined) state.mode = dto.mode;
  // Se guarda el MÁXIMO (seq, iat) visto: un latido sin `lastApplied` no borra la referencia de
  // SEQ_REGRESSION y uno que retrocede no la rebaja. Un `lastApplied` imposible (seq nunca
  // emitido o iat en el futuro) no entra en el máximo: si entrara, cada latido legítimo
  // parecería un retroceso para siempre.
  const num = (value: unknown) =>
    typeof value === 'number' ? value : undefined;
  const reported =
    dto.lastApplied &&
    (!limits ||
      (dto.lastApplied.seq <= limits.maxSeq &&
        dto.lastApplied.iat <= limits.maxIat))
      ? dto.lastApplied
      : undefined;
  const seq = Math.max(reported?.seq ?? -1, num(previous?.seq) ?? -1);
  const iat = Math.max(reported?.iat ?? -1, num(previous?.iat) ?? -1);
  if (seq >= 0 && iat >= 0) state.lastApplied = { seq, iat };
  if (dto.health) {
    state.health = pick({
      backend: dto.health.backend,
      db: dto.health.db,
      updater: dto.health.updater,
    });
  }
  if (dto.backup?.lastOkAt) {
    const at = new Date(dto.backup.lastOkAt);
    if (!Number.isNaN(at.getTime()))
      state.backup = { lastOkAt: at.toISOString() };
  }
  if (dto.disk?.freeMb !== undefined) state.disk = { freeMb: dto.disk.freeMb };
  if (dto.update) {
    state.update = pick({
      deploymentId: dto.update.deploymentId,
      state: dto.update.state,
      step: dto.update.step,
      error: dto.update.error,
    });
  }
  return state;
}

function pick(values: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(values).filter(([, v]) => v !== undefined),
  );
}
