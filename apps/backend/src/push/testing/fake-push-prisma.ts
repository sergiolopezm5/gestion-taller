import { Prisma } from '@prisma/client';

type Row = Record<string, any>;

/** ¿La fila cumple el `where`? Cubre lo que usa push: igualdad, in, gt/gte/lt, not, OR. */
export function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return (cond as Row[]).some((w) => matches(row, w));
    const value = row[key];
    if (cond instanceof Date) return value?.getTime() === cond.getTime();
    if (cond && typeof cond === 'object') {
      const c = cond as Row;
      if ('in' in c && !(c.in as unknown[]).includes(value)) return false;
      if ('not' in c && (c.not === null ? value == null : value === c.not))
        return false;
      // En SQL, comparar con NULL nunca es verdadero.
      if (('gte' in c || 'gt' in c || 'lt' in c || 'lte' in c) && value == null)
        return false;
      if ('gte' in c && !(value >= c.gte)) return false;
      if ('lte' in c && !(value <= c.lte)) return false;
      if ('gt' in c && !(value > c.gt)) return false;
      if ('lt' in c && !(value < c.lt)) return false;
      return true;
    }
    return cond === null ? value == null : value === cond;
  });
}

let seq = 0;

/** Tabla en memoria con la parte de la API de Prisma que usa el módulo push. */
export class FakeTable {
  rows: Row[] = [];
  constructor(
    private readonly unique: string[] = [],
    /** Clave compuesta única (`@@unique`), para `createManyAndReturn({ skipDuplicates })`. */
    private readonly compositeKey: string[] = [],
  ) {}

  create = jest.fn(async ({ data }: { data: Row }) => {
    for (const u of this.unique)
      if (this.rows.some((r) => r[u] === data[u]))
        throw new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
        });
    const now = new Date();
    const row = {
      id: `id-${++seq}`,
      failureCount: 0,
      lastSuccessAt: null,
      createdAt: now,
      updatedAt: now,
      ...data,
    };
    this.rows.push(row);
    return row;
  });
  createManyAndReturn = jest.fn(
    async ({
      data,
      skipDuplicates,
    }: {
      data: Row[];
      skipDuplicates?: boolean;
    }) => {
      const keyOf = (r: Row) =>
        JSON.stringify(
          this.compositeKey.map((k) =>
            r[k] instanceof Date ? r[k].getTime() : r[k],
          ),
        );
      const created: Row[] = [];
      for (const d of data) {
        if (this.rows.some((r) => keyOf(r) === keyOf(d))) {
          if (skipDuplicates) continue;
          throw new Error('unique');
        }
        const row = { id: `id-${++seq}`, notifiedAt: new Date(), ...d };
        this.rows.push(row);
        created.push({ ...row });
      }
      return created;
    },
  );
  findUnique = jest.fn(async ({ where }: { where: Row }) => {
    const row = this.rows.find((r) => matches(r, where));
    return row ? { ...row } : null;
  });
  findFirst = jest.fn(async ({ where }: { where?: Row } = {}) => {
    const row = this.rows.find((r) => matches(r, where));
    return row ? { ...row } : null;
  });
  findMany = jest.fn(
    async ({ where, orderBy }: { where?: Row; orderBy?: Row } = {}) => {
      let list = this.rows
        .filter((r) => matches(r, where))
        .map((r) => ({ ...r }));
      if (orderBy) {
        const [[k, dir]] = Object.entries(orderBy);
        list = list.sort((a, b) =>
          dir === 'asc' ? (a[k] > b[k] ? 1 : -1) : a[k] > b[k] ? -1 : 1,
        );
      }
      return list;
    },
  );
  updateMany = jest.fn(async ({ where, data }: { where: Row; data: Row }) => {
    const hit = this.rows.filter((r) => matches(r, where));
    for (const r of hit) {
      for (const [k, v] of Object.entries(data)) {
        if (v && typeof v === 'object' && 'increment' in (v as Row))
          r[k] = (r[k] ?? 0) + (v as Row).increment;
        else r[k] = v;
      }
      r.updatedAt = new Date(Date.now() + 1);
    }
    return { count: hit.length };
  });
  deleteMany = jest.fn(async ({ where }: { where?: Row } = {}) => {
    const keep = this.rows.filter((r) => !matches(r, where));
    const count = this.rows.length - keep.length;
    this.rows = keep;
    return { count };
  });
  upsert = jest.fn(async ({ where, create, update }: any) => {
    const key = Object.values(where)[0] as Row;
    const row = this.rows.find((r) => matches(r, key));
    if (row) Object.assign(row, update);
    else this.rows.push({ id: `id-${++seq}`, ...create });
    return row ?? create;
  });
}

export class FakePushPrisma {
  pushSubscription = new FakeTable(['endpoint']);
  userPushPreference = new FakeTable();
  workOrderStatusAlertPush = new FakeTable(
    [],
    ['workOrderId', 'statusChangedAt'],
  );
  workOrderColumn = new FakeTable();
  workOrder = new FakeTable();
  tenantSettings = new FakeTable();
  agendaEvent = new FakeTable();
  tenantBranding = new FakeTable();
  user = new FakeTable();
  $transaction = jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops));

  addUser(row: Row) {
    this.user.rows.push({ isSchedulable: false, ...row });
  }
}

export function validKeys(seed = 1): { p256dh: string; auth: string } {
  const p = Buffer.alloc(65, seed);
  p[0] = 0x04;
  return {
    p256dh: p.toString('base64url'),
    auth: Buffer.alloc(16, seed).toString('base64url'),
  };
}
