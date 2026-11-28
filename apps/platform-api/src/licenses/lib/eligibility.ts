/**
 * Quién puede tener licencia (puro, sin BD). Devuelve `null` si puede, o el motivo en español.
 * - INSTANCE: solo instancias dedicadas no borradas.
 * - TENANT: solo talleres de la SaaS (no borrada) en PENDING, ACTIVE o SUSPENDED y con cliente.
 *   Un ADOPTED sin asignar no tiene licencia, y los de una dedicada usan la de la instancia.
 */
export function instanceIneligibility(instance: {
  type: string;
  status: string;
}): string | null {
  if (instance.type !== 'DEDICATED') {
    return 'La SaaS no tiene licencia de instancia: la licencia es de cada taller.';
  }
  if (instance.status === 'DELETED') return 'La instancia está dada de baja.';
  return null;
}

const TENANT_STATES = ['PENDING', 'ACTIVE', 'SUSPENDED'];

export function tenantIneligibility(
  instance: { type: string; status: string },
  tenant: { status: string; clientId: string | null },
): string | null {
  if (instance.type !== 'SAAS') {
    return 'Este taller usa la licencia de la instancia dedicada.';
  }
  if (instance.status === 'DELETED') return 'La instancia está dada de baja.';
  if (tenant.status === 'DELETED') return 'El taller está dado de baja.';
  if (tenant.status === 'ADOPTED' || !tenant.clientId) {
    return 'Asigna primero el taller a un cliente.';
  }
  if (!TENANT_STATES.includes(tenant.status)) {
    return 'El estado del taller no admite licencia.';
  }
  return null;
}
