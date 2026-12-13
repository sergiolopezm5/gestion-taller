import { PrismaService } from '../prisma/prisma.service';
import { createSessionUsers } from './session-users';

export const TENANT_A = 'tenant-a';
export const TENANT_B = 'tenant-b';

type Where = { id?: string; tenantId?: string };
type Row = { id: string; tenantId: string };

/** Filas que casan: exige tenantId en el where, como una BD con dos talleres. */
function matching<T extends Row>(rows: T[], where: Where): T[] {
  return rows.filter(
    (r) =>
      where.tenantId !== undefined &&
      r.tenantId === where.tenantId &&
      (where.id === undefined || r.id === where.id),
  );
}

function table<T extends Row>(rows: T[]) {
  return {
    findMany: jest.fn(async ({ where }: { where: Where }) =>
      matching(rows, where),
    ),
    findFirst: jest.fn(
      async ({ where }: { where: Where }) => matching(rows, where)[0] ?? null,
    ),
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'nuevo',
      ...data,
    })),
    updateMany: jest.fn(async ({ where }: { where: Where }) => ({
      count: matching(rows, where).length,
    })),
    deleteMany: jest.fn(async ({ where }: { where: Where }) => ({
      count: matching(rows, where).length,
    })),
  };
}

/**
 * Prisma simulado para clientes y vehículos: un cliente (`c-a`, `c-b`) y un
 * vehículo (`v-a`, `v-b`) por taller. Solo devuelve o cuenta una fila si el
 * `where` lleva el tenantId correcto.
 */
export function buildCustomersVehiclesPrisma(workOrdersOfVehicle = 0) {
  const customer = table([
    { id: 'c-a', tenantId: TENANT_A, name: 'Cliente A', isActive: true },
    { id: 'c-b', tenantId: TENANT_B, name: 'Cliente B', isActive: true },
  ]);
  const vehicle = table([
    { id: 'v-a', tenantId: TENANT_A, customerId: 'c-a', plate: '1234ABC' },
    { id: 'v-b', tenantId: TENANT_B, customerId: 'c-b', plate: '5678DEF' },
  ]);
  const workOrder = { count: jest.fn(async () => workOrdersOfVehicle) };
  // T-0046: la JwtStrategy busca el usuario del token; `sessions.sign` lo registra.
  const sessions = createSessionUsers();
  const writes = [
    customer.create,
    customer.updateMany,
    vehicle.create,
    vehicle.updateMany,
    vehicle.deleteMany,
  ];
  return {
    prisma: {
      customer,
      vehicle,
      workOrder,
      user: { findUnique: sessions.findUnique },
    } as unknown as PrismaService,
    sessions,
    customer,
    vehicle,
    workOrder,
    writes,
  };
}
