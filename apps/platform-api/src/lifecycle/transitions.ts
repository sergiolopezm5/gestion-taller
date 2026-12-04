import { ConflictException } from '@nestjs/common';

/** Máquina de estados de las tres entidades. Puro: sin acceso a BD. */
export type Entity = 'client' | 'instance' | 'tenant';

const RULES: Record<Entity, Record<string, readonly string[]>> = {
  client: {
    ACTIVE: ['DELETED'],
    DELETED: [],
  },
  instance: {
    PENDING_REGISTRATION: ['DELETED'],
    ACTIVE: ['SUSPENDED', 'DELETED'],
    SUSPENDED: ['ACTIVE', 'DELETED'],
    DELETED: [],
  },
  tenant: {
    PENDING: ['DELETED'],
    ACTIVE: ['SUSPENDED', 'DELETED'],
    SUSPENDED: ['ACTIVE', 'DELETED'],
    ADOPTED: ['DELETED'],
    DELETED: [],
  },
};

/**
 * Transiciones que SOLO hace el sistema (contrato `/v1`): el panel nunca las ofrece (D-057).
 * Separadas de RULES para que `assertTransition`/`canTransition` del panel no puedan usarlas.
 */
const SYSTEM_RULES: Partial<Record<Entity, Record<string, readonly string[]>>> =
  {
    instance: { PENDING_REGISTRATION: ['ACTIVE'] },
    tenant: { PENDING: ['ACTIVE'] },
  };

/** Asignación desde el panel (OWNER/SUPPORT): único camino de un taller ADOPTED a ACTIVE. */
export function assertAssignable(status: string): void {
  if (status !== 'ADOPTED') {
    throw new ConflictException(
      'Solo se puede asignar un taller adoptado pendiente de asignar.',
    );
  }
}

const LABEL: Record<Entity, string> = {
  client: 'el cliente',
  instance: 'la instancia',
  tenant: 'el taller',
};

export function canTransition(
  entity: Entity,
  from: string,
  to: string,
): boolean {
  return RULES[entity][from]?.includes(to) ?? false;
}

export function canSystemTransition(
  entity: Entity,
  from: string,
  to: string,
): boolean {
  return SYSTEM_RULES[entity]?.[from]?.includes(to) ?? false;
}

/** Estados desde los que el sistema puede llegar a `to` (para el `where` atómico). */
export function systemStatesFrom(entity: Entity, to: string): string[] {
  return Object.entries(SYSTEM_RULES[entity] ?? {})
    .filter(([, targets]) => targets.includes(to))
    .map(([from]) => from);
}

/** Estados desde los que se puede llegar a `to` (para el `where` de la actualización atómica). */
export function statesFrom(entity: Entity, to: string): string[] {
  return Object.entries(RULES[entity])
    .filter(([, targets]) => targets.includes(to))
    .map(([from]) => from);
}

/** Lanza 409 si el cambio no es válido. */
export function assertTransition(
  entity: Entity,
  from: string,
  to: string,
): void {
  if (canTransition(entity, from, to)) return;
  const message =
    from === 'DELETED'
      ? `${capitalize(LABEL[entity])} está dado de baja y no admite más cambios.`
      : `No se puede pasar ${LABEL[entity]} de ${from} a ${to}.`;
  throw new ConflictException(message);
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
