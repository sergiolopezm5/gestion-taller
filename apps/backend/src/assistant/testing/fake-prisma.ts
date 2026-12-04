/**
 * Apoyo solo para tests del asistente: un Prisma en memoria con la semántica mínima de los
 * `where` que usa el módulo (igualdad, null, in/notIn, gt/lt/lte, contains/equals, AND, OR). Devuelve copias, como
 * Prisma, para que las carreras entre dos peticiones sean reales. Registra cada llamada para
 * poder comprobar que toda consulta lleva el `tenantId` del argumento.
 */
type Row = Record<string, any>;

function isOperator(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !(value instanceof Date) &&
    ['in', 'notIn', 'gt', 'gte', 'lt', 'lte', 'not', 'contains', 'equals'].some(
      (k) => k in value,
    )
  );
}

const num = (v: unknown) => (v instanceof Date ? v.getTime() : (v as number));

export function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, expected]) => {
    if (key === 'OR')
      return (expected as Row[]).some((clause) => matches(row, clause));
    if (key === 'AND')
      return (expected as Row[]).every((clause) => matches(row, clause));
    const actual = row[key];
    if (isOperator(expected)) {
      const op = expected as Record<string, any>;
      if ('in' in op && !op.in.includes(actual)) return false;
      if ('notIn' in op && op.notIn.includes(actual)) return false;
      if ('not' in op && (actual ?? null) === (op.not ?? null)) return false;
      const text = (v: unknown) => String(v ?? '').toLowerCase();
      if ('contains' in op && !text(actual).includes(text(op.contains)))
        return false;
      if (
        'equals' in op &&
        !(actual != null && text(actual) === text(op.equals))
      )
        return false;
      if ('gt' in op && !(actual != null && num(actual) > num(op.gt)))
        return false;
      if ('gte' in op && !(actual != null && num(actual) >= num(op.gte)))
        return false;
      if ('lt' in op && !(actual != null && num(actual) < num(op.lt)))
        return false;
      if ('lte' in op && !(actual != null && num(actual) <= num(op.lte)))
        return false;
      return true;
    }
    // Filtro sobre una relación anidada (`vehicle: { plate: … }`).
    if (expected && typeof expected === 'object' && !(expected instanceof Date))
      return (
        !!actual &&
        typeof actual === 'object' &&
        matches(actual as Row, expected as Row)
      );
    return (actual ?? null) === (expected ?? null);
  });
}

/** Ordena por `createdAt desc` o por un campo asc, como los `orderBy` que usa el módulo. */
function ordered(rows: Row[], orderBy: Row | Row[] | undefined): Row[] {
  const first = Array.isArray(orderBy) ? orderBy[0] : orderBy;
  const [field, dir] = first ? Object.entries(first)[0] : [];
  if (!field) return rows;
  const key = (r: Row) => num(r[field]) as any;
  return [...rows].sort(
    (a, b) =>
      (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) *
      (dir === 'desc' ? -1 : 1),
  );
}

function applyData(row: Row, data: Row) {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && 'increment' in value)
      row[key] = (row[key] ?? 0) + (value as any).increment;
    else row[key] = value;
  }
  row.updatedAt = new Date();
}

export function draftRow(overrides: Row = {}): Row {
  return {
    id: 'draft-1',
    tenantId: 'tenant-1',
    authorUserId: 'user-m',
    authorRole: 'MECHANIC',
    source: 'TEXT',
    usedAi: false,
    transcript: 'empieza fichaje en la 1234 BCD',
    contextWorkOrderId: null,
    workOrderId: null,
    actions: [],
    notUnderstood: [],
    notice: null,
    sttProvider: null,
    status: 'OPEN',
    revision: 0,
    applyingAt: null,
    confirmedAt: null,
    approvedByUserId: null,
    approvedAt: null,
    rejectedByUserId: null,
    rejectedAt: null,
    rejectReason: null,
    appliedAt: null,
    expiresAt: new Date(Date.now() + 10 * 86_400_000),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

export class FakeAssistantPrisma {
  drafts: Row[] = [];
  workOrders: Row[] = [];
  services: Row[] = [];
  timeEntries: Row[] = [];
  /** Cada material lleva su `inventoryItem` ({ id } o null) dentro, como el `select` del resolutor. */
  materials: Row[] = [];
  /** Cada línea de inventario lleva su `material` dentro. */
  inventoryItems: Row[] = [];
  vehicles: Row[] = [];
  /** Cada plantilla lleva sus `labors` ({ estimatedMinutes }). */
  serviceTemplates: Row[] = [];
  tenantSettingsRows: Row[] = [];
  /** Cada cita lleva su `vehicle` ({ plate } o null) dentro, como el `select` del localizador. */
  appointments: Row[] = [];
  private seq = 0;

  /** Todas las condiciones `where` recibidas, por modelo y operación. */
  readonly wheres: { op: string; where: Row }[] = [];
  private spy(op: string, where: Row | undefined) {
    this.wheres.push({ op, where: where ?? {} });
  }

  assistantDraft = {
    create: jest.fn(async ({ data }: { data: Row }) => {
      const row = draftRow({ id: `draft-new-${++this.seq}`, ...data });
      this.drafts.push(row);
      return { ...row };
    }),
    findFirst: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('draft.findFirst', where);
      const row = this.drafts.find((d) => matches(d, where));
      return row ? { ...row } : null;
    }),
    findMany: jest.fn(async ({ where, skip = 0, take }: Row) => {
      this.spy('draft.findMany', where);
      const found = this.drafts.filter((d) => matches(d, where));
      return found.slice(skip, take ? skip + take : undefined).map((r) => ({
        ...r,
      }));
    }),
    count: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('draft.count', where);
      return this.drafts.filter((d) => matches(d, where)).length;
    }),
    updateMany: jest.fn(async ({ where, data }: { where: Row; data: Row }) => {
      this.spy('draft.updateMany', where);
      const found = this.drafts.filter((d) => matches(d, where));
      found.forEach((d) => applyData(d, data));
      return { count: found.length };
    }),
    deleteMany: jest.fn(async ({ where }: { where: Row }) => {
      const before = this.drafts.length;
      this.drafts = this.drafts.filter((d) => !matches(d, where));
      return { count: before - this.drafts.length };
    }),
  };

  workOrder = {
    findFirst: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('workOrder.findFirst', where);
      const row = this.workOrders.find((w) => matches(w, where));
      return row ? { ...row } : null;
    }),
    findMany: jest.fn(async ({ where, skip = 0, take, orderBy }: Row) => {
      this.spy('workOrder.findMany', where);
      const found = ordered(
        this.workOrders.filter((w) => matches(w, where)),
        orderBy,
      );
      return found
        .slice(skip, take ? skip + take : undefined)
        .map((w) => ({ ...w }));
    }),
    count: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('workOrder.count', where);
      return this.workOrders.filter((w) => matches(w, where)).length;
    }),
  };

  workOrderService = {
    findMany: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('workOrderService.findMany', where);
      return this.services.filter((s) => matches(s, where));
    }),
    findFirst: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('workOrderService.findFirst', where);
      const row = this.services.find((s) => matches(s, where));
      return row ? { ...row } : null;
    }),
  };

  material = {
    findMany: jest.fn(
      async ({ where, take }: { where: Row; take?: number }) => {
        this.spy('material.findMany', where);
        return this.materials
          .filter((m) => matches(m, where))
          .slice(0, take)
          .map((m) => ({ ...m }));
      },
    ),
  };

  inventoryItem = {
    findFirst: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('inventoryItem.findFirst', where);
      const row = this.inventoryItems.find((i) => matches(i, where));
      return row ? { ...row } : null;
    }),
  };

  vehicle = {
    findMany: jest.fn(async ({ where, take, skip = 0, orderBy }: Row) => {
      this.spy('vehicle.findMany', where);
      return ordered(
        this.vehicles.filter((v) => matches(v, where)),
        orderBy,
      )
        .slice(skip, take ? skip + take : undefined)
        .map((v) => ({ ...v }));
    }),
    count: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('vehicle.count', where);
      return this.vehicles.filter((v) => matches(v, where)).length;
    }),
    findFirst: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('vehicle.findFirst', where);
      const row = this.vehicles.find((v) => matches(v, where));
      return row ? { ...row } : null;
    }),
  };

  serviceTemplate = {
    findMany: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('serviceTemplate.findMany', where);
      return this.serviceTemplates
        .filter((t) => matches(t, where))
        .map((t) => ({ ...t }));
    }),
    findFirst: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('serviceTemplate.findFirst', where);
      const row = this.serviceTemplates.find((t) => matches(t, where));
      return row ? { ...row } : null;
    }),
  };

  appointment = {
    findFirst: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('appointment.findFirst', where);
      const row = this.appointments.find((a) => matches(a, where));
      return row ? { ...row } : null;
    }),
    findMany: jest.fn(async ({ where, take, orderBy }: Row) => {
      this.spy('appointment.findMany', where);
      return ordered(
        this.appointments.filter((a) => matches(a, where)),
        orderBy,
      )
        .slice(0, take)
        .map((a) => ({ ...a }));
    }),
  };

  tenantSettings = {
    findFirst: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('tenantSettings.findFirst', where);
      const row = this.tenantSettingsRows.find((t) => matches(t, where));
      return row ? { ...row } : null;
    }),
  };

  timeEntry = {
    findFirst: jest.fn(async ({ where }: { where: Row }) => {
      this.spy('timeEntry.findFirst', where);
      const row = this.timeEntries.find((t) => matches(t, where));
      return row ? { ...row } : null;
    }),
  };

  /** Toda consulta registrada debe llevar este `tenantId`. */
  expectAllScopedTo(tenantId: string) {
    expect(this.wheres.length).toBeGreaterThan(0);
    for (const { op, where } of this.wheres)
      expect({ op, tenantId: where.tenantId }).toEqual({ op, tenantId });
  }
}
