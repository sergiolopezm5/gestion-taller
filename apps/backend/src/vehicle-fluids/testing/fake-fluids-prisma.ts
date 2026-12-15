/**
 * Apoyo solo para tests de fluidos: un Prisma en memoria que filtra por `where` de verdad
 * (igualdad, `in`) y entiende el `upsert` por la clave compuesta `tenantId_plate_source`.
 * Devuelve copias, como Prisma, y guarda cada `where` recibido para comprobar que toda
 * consulta lleva el `tenantId`.
 */
type Row = Record<string, any>;

function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, expected]) => {
    if (expected && typeof expected === 'object' && 'in' in expected)
      return (expected as { in: unknown[] }).in.includes(row[key]);
    return (row[key] ?? null) === (expected ?? null);
  });
}

export class FakeFluidsPrisma {
  profiles: Row[] = [];
  settings: Row[] = [];
  readonly wheres: { op: string; where: Row }[] = [];
  private seq = 0;

  setSettings(tenantId: string, allowed: boolean, enabled: boolean) {
    this.settings = this.settings.filter((s) => s.tenantId !== tenantId);
    this.settings.push({
      tenantId,
      fluidsLookupAllowed: allowed,
      fluidsLookupEnabled: enabled,
    });
  }

  tenantSettings = {
    findUnique: jest.fn(async ({ where }: { where: Row }) => {
      this.wheres.push({ op: 'settings.findUnique', where });
      const row = this.settings.find((s) => matches(s, where));
      return row ? { ...row } : null;
    }),
  };

  vehicleFluidProfile = {
    findMany: jest.fn(async ({ where }: { where: Row }) => {
      this.wheres.push({ op: 'profile.findMany', where });
      return this.profiles
        .filter((p) => matches(p, where))
        .sort((a, b) => b.fetchedAt.getTime() - a.fetchedAt.getTime())
        .map((p) => ({ ...p }));
    }),
    upsert: jest.fn(
      async ({
        where,
        create,
        update,
      }: {
        where: { tenantId_plate_source: Row };
        create: Row;
        update: Row;
      }) => {
        const key = where.tenantId_plate_source;
        this.wheres.push({ op: 'profile.upsert', where: key });
        const found = this.profiles.find((p) => matches(p, key));
        if (found) {
          Object.assign(found, update);
          return { ...found };
        }
        const row = { id: `fp-${++this.seq}`, ...create };
        this.profiles.push(row);
        return { ...row };
      },
    ),
  };
}
