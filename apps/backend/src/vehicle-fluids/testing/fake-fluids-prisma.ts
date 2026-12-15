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

/** Respeta `select`: solo devuelve las columnas pedidas (sin `select`, la fila entera). */
function pick(row: Row, select?: Row): Row {
  if (!select) return { ...row };
  return Object.fromEntries(
    Object.keys(select)
      .filter((k) => select[k])
      .map((k) => [k, row[k]]),
  );
}

export class FakeFluidsPrisma {
  profiles: Row[] = [];
  images: Row[] = [];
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
    findUnique: jest.fn(
      async ({
        where,
        select,
      }: {
        where: { tenantId_plate_source: Row };
        select?: Row;
      }) => {
        const key = where.tenantId_plate_source;
        this.wheres.push({ op: 'profile.findUnique', where: key });
        const row = this.profiles.find((p) => matches(p, key));
        return row ? pick(row, select) : null;
      },
    ),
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

  /** Tabla global `FluidProductImage` (clave `source_productId`; sin `tenantId`). */
  fluidProductImage = {
    findUnique: jest.fn(
      async ({
        where,
        select,
      }: {
        where: { source_productId: Row };
        select?: Row;
      }) => {
        const key = where.source_productId;
        this.wheres.push({ op: 'image.findUnique', where: key });
        const row = this.images.find((i) => matches(i, key));
        return row ? pick(row, select) : null;
      },
    ),
    upsert: jest.fn(
      async ({
        where,
        create,
        update,
        select,
      }: {
        where: { source_productId: Row };
        create: Row;
        update: Row;
        select?: Row;
      }) => {
        const key = where.source_productId;
        this.wheres.push({ op: 'image.upsert', where: key });
        const found = this.images.find((i) => matches(i, key));
        if (found) {
          Object.assign(found, update);
          return pick(found, select);
        }
        const row = { id: `fi-${++this.seq}`, ...create };
        this.images.push(row);
        return pick(row, select);
      },
    ),
  };
}
