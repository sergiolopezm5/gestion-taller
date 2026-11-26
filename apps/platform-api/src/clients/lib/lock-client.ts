import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Bloquea la fila del cliente (FOR UPDATE) y comprueba que existe y está ACTIVE.
 * Así una baja de cliente a la vez que un alta que lo referencia no deja datos huérfanos.
 */
export async function lockActiveClient(
  tx: Prisma.TransactionClient,
  clientId: string,
): Promise<{ id: string; name: string }> {
  const rows = await tx.$queryRaw<
    { id: string; name: string; status: string }[]
  >`SELECT "id", "name", "status"::text AS "status" FROM "Client" WHERE "id" = ${clientId} FOR UPDATE`;
  const client = rows[0];
  if (!client || client.status !== 'ACTIVE') {
    throw new BadRequestException(
      'El cliente indicado no existe o está dado de baja.',
    );
  }
  return { id: client.id, name: client.name };
}

/** NIF/CIF comparable: mayúsculas y sin espacios, guiones ni puntos. */
export function normalizeTaxId(value: string | null | undefined) {
  if (!value) return null;
  const normalized = value.toUpperCase().replace(/[\s.\-/]/g, '');
  return normalized === '' ? null : normalized;
}
