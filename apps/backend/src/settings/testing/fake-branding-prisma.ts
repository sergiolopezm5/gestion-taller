/**
 * Prisma en memoria solo con lo que usan `BrandingService` y `DisplayScreensService`: filas de
 * `TenantBranding` por taller. Registra las consultas para comprobar `select` y `tenantId`.
 */
export interface BrandingRow {
  id: string;
  tenantId: string;
  appKey: string;
  appShortName: string | null;
  logoVersion: number;
  logoPng: Buffer | null;
  icon192Png: Buffer | null;
  icon512Png: Buffer | null;
  maskable512Png: Buffer | null;
  appleTouch180Png: Buffer | null;
  favicon32Png: Buffer | null;
  logoUpdatedAt: Date | null;
  logoUpdatedByUserId: string | null;
}

export interface FakeCall {
  op: string;
  args: any;
}

export interface FakeTenant {
  name: string;
  companyName?: string | null;
  brandColor?: string;
  /** Datos de contacto sembrados en `Tenant`/`TenantSettings`: solo salen si el `select` los pide. */
  tenantExtra?: Record<string, unknown>;
  settingsExtra?: Record<string, unknown>;
}

export function createFakePrisma(tenants: Record<string, FakeTenant>) {
  const rows = new Map<string, BrandingRow>();
  const settingsLogoUrl = new Map<string, string | null>(
    Object.keys(tenants).map((id) => [id, 'https://old.example/logo.png']),
  );
  const calls: FakeCall[] = [];
  let seq = 0;
  const record = (op: string, args: any) => calls.push({ op, args });

  /** Proyección recursiva de un `select` de Prisma (booleanos y `{ select }` anidados). */
  const pick = (source: any, select: Record<string, any>): any =>
    Object.fromEntries(
      Object.keys(select)
        .filter((k) => select[k])
        .map((k) => [
          k,
          select[k] === true
            ? source?.[k]
            : source?.[k] == null
              ? null
              : pick(source[k], select[k].select),
        ]),
    );

  const tenantOf = (tenantId: string) => {
    const t = tenants[tenantId];
    return {
      name: t.name,
      ...t.tenantExtra,
      settings: {
        companyName: t.companyName ?? null,
        brandColor: t.brandColor ?? '#2575FF',
        ...t.settingsExtra,
      },
    };
  };

  const project = (row: BrandingRow, select: Record<string, any>) =>
    pick({ ...row, tenant: tenantOf(row.tenantId) }, select);

  const tenantBranding = {
    findUnique: jest.fn(async (args: any) => {
      record('tenantBranding.findUnique', args);
      const row = rows.get(args.where.tenantId);
      return row ? project(row, args.select) : null;
    }),
    findFirst: jest.fn(async (args: any) => {
      record('tenantBranding.findFirst', args);
      const w = args.where;
      const row = [...rows.values()].find(
        (r) =>
          (w.tenantId === undefined || r.tenantId === w.tenantId) &&
          (w.appKey === undefined || r.appKey === w.appKey) &&
          Object.entries(w).every(
            ([k, cond]: [string, any]) =>
              !(cond && cond.not === null) || (r as any)[k] !== null,
          ),
      );
      return row ? project(row, args.select) : null;
    }),
    create: jest.fn(async (args: any) => {
      record('tenantBranding.create', args);
      if (
        [...rows.values()].some(
          (r) =>
            r.appKey === args.data.appKey || r.tenantId === args.data.tenantId,
        )
      )
        throw Object.assign(new Error('unique'), { code: 'P2002' });
      const row: BrandingRow = {
        id: `b${++seq}`,
        appShortName: null,
        logoVersion: 0,
        logoPng: null,
        icon192Png: null,
        icon512Png: null,
        maskable512Png: null,
        appleTouch180Png: null,
        favicon32Png: null,
        logoUpdatedAt: null,
        logoUpdatedByUserId: null,
        ...args.data,
      };
      rows.set(row.tenantId, row);
      return project(row, args.select);
    }),
    update: jest.fn(async (args: any) => {
      record('tenantBranding.update', args);
      const row = rows.get(args.where.tenantId);
      if (!row) throw new Error('not found');
      const { logoVersion, ...rest } = args.data;
      Object.assign(row, rest);
      if (logoVersion?.increment) row.logoVersion += logoVersion.increment;
      return project(row, args.select);
    }),
  };

  const prisma = {
    tenant: {
      findUnique: jest.fn(async (args: any) => {
        record('tenant.findUnique', args);
        const t = tenants[args.where.id];
        if (!t) return null;
        const branding = rows.get(args.where.id);
        return {
          name: t.name,
          settings: { companyName: t.companyName ?? null },
          branding: branding
            ? project(branding, args.select.branding.select)
            : null,
        };
      }),
    },
    tenantBranding,
    tenantSettings: {
      updateMany: jest.fn(async (args: any) => {
        record('tenantSettings.updateMany', args);
        settingsLogoUrl.set(args.where.tenantId, args.data.companyLogoUrl);
        return { count: 1 };
      }),
    },
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };

  return { prisma, rows, calls, settingsLogoUrl };
}
