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

/** Sin contacto: más de 45 minutos (3 latidos de 15 min). */
export const NO_CONTACT_MS = 45 * 60_000;

@Injectable()
export class OverviewService {
  constructor(private readonly prisma: PrismaService) {}

  /** Recuentos por estado para el Inicio del panel (todos los estados, también a cero). */
  async get() {
    const silentBefore = new Date(Date.now() - NO_CONTACT_MS);
    const [
      clients,
      instances,
      tenants,
      withoutContact,
      openAlerts,
      dedicatedWithoutLicense,
      tenantsWithoutLicense,
    ] = await Promise.all([
      this.prisma.client.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.instance.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.managedTenant.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      // Con clave (ya registradas) y sin contacto en 45 min (3 latidos de 15 min).
      this.prisma.instance.count({
        where: {
          status: { in: ['ACTIVE', 'SUSPENDED'] },
          keyHash: { not: null },
          OR: [
            { lastContactAt: null },
            { lastContactAt: { lt: silentBefore } },
          ],
        },
      }),
      this.prisma.instanceAlert.count({ where: { resolvedAt: null } }),
      // Sin licencia: solo lo que PODRÍA tenerla (dedicadas no borradas y talleres de la SaaS
      // PENDING/ACTIVE/SUSPENDED con cliente; un ADOPTED sin asignar no cuenta).
      this.prisma.instance.count({
        where: {
          type: 'DEDICATED',
          status: { not: 'DELETED' },
          license: { is: null },
        },
      }),
      this.prisma.managedTenant.count({
        where: {
          status: { in: ['PENDING', 'ACTIVE', 'SUSPENDED'] },
          clientId: { not: null },
          instance: { is: { type: 'SAAS', status: { not: 'DELETED' } } },
          license: { is: null },
        },
      }),
    ]);
    return {
      clients: fill(zeroed(ClientStatus), clients),
      instances: fill(zeroed(InstanceStatus), instances),
      tenants: fill(zeroed(ManagedTenantStatus), tenants),
      instancesWithoutContact: withoutContact,
      openAlerts,
      withoutLicense: {
        dedicatedInstances: dedicatedWithoutLicense,
        saasTenants: tenantsWithoutLicense,
      },
    };
  }
}
