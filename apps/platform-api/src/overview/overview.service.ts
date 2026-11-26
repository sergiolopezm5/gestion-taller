import { Injectable } from '@nestjs/common';
import {
  ClientStatus,
  InstanceStatus,
  ManagedTenantStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

function zeroed<T extends string>(values: Record<T, T>) {
  return Object.fromEntries(
    Object.keys(values).map((key) => [key, 0]),
  ) as Record<T, number>;
}

function fill<T extends string>(
  base: Record<T, number>,
  groups: { status: T; _count: { _all: number } }[],
) {
  for (const g of groups) base[g.status] = g._count._all;
  return base;
}

@Injectable()
export class OverviewService {
  constructor(private readonly prisma: PrismaService) {}

  /** Recuentos por estado para el Inicio del panel (todos los estados, también a cero). */
  async get() {
    const [clients, instances, tenants] = await Promise.all([
      this.prisma.client.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.instance.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.managedTenant.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);
    return {
      clients: fill(zeroed(ClientStatus), clients),
      instances: fill(zeroed(InstanceStatus), instances),
      tenants: fill(zeroed(ManagedTenantStatus), tenants),
    };
  }
}
