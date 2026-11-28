import { PrismaClient } from '@prisma/client';
import { ownerDb, resetData, runtimeDb } from './support/app';

/**
 * La auditoría es de solo inserción para el rol con el que corre la API.
 * Se prueba con el rol real (platform_runtime), no con un mock.
 */
describe('rol platform_runtime sobre AuditEvent (Postgres real)', () => {
  let runtime: PrismaClient;
  let owner: PrismaClient;

  beforeAll(async () => {
    owner = ownerDb();
    runtime = runtimeDb();
  });
  afterAll(async () => {
    await runtime.$disconnect();
    await owner.$disconnect();
  });
  beforeEach(async () => {
    await resetData(owner);
    await owner.$executeRawUnsafe(
      `INSERT INTO "AuditEvent" ("id","action") VALUES (gen_random_uuid(), 'seed')`,
    );
  });

  const denied = (sql: string) =>
    expect(runtime.$executeRawUnsafe(sql)).rejects.toThrow(
      /permission denied/i,
    );
  // DDL: Postgres responde "must be owner" / "permission denied" (SQLSTATE 42501).
  const ddlDenied = (sql: string) =>
    expect(runtime.$executeRawUnsafe(sql)).rejects.toThrow(
      /42501|permission denied|must be owner/i,
    );

  it('la conexión de prueba es realmente platform_runtime y no es superusuario', async () => {
    const [row] = await runtime.$queryRaw<
      { u: string; super: boolean; createrole: boolean }[]
    >`SELECT current_user AS u, r.rolsuper AS super, r.rolcreaterole AS createrole
        FROM pg_roles r WHERE r.rolname = current_user`;
    expect(row).toEqual({
      u: 'platform_runtime',
      super: false,
      createrole: false,
    });
  });

  it('INSERT y SELECT funcionan', async () => {
    await runtime.$executeRawUnsafe(
      `INSERT INTO "AuditEvent" ("id","action") VALUES (gen_random_uuid(), 'x.insert')`,
    );
    const rows = await runtime.$queryRaw<{ action: string }[]>`
      SELECT "action" FROM "AuditEvent" ORDER BY "action"`;
    expect(rows.map((r) => r.action)).toEqual(['seed', 'x.insert']);
  });

  it('UPDATE falla con permission denied (también sobre una sola columna)', async () => {
    await denied(`UPDATE "AuditEvent" SET "action" = 'manipulado'`);
    await denied(
      `UPDATE "AuditEvent" SET "ip" = '1.1.1.1' WHERE "action" = 'seed'`,
    );
  });

  it('DELETE falla con permission denied', async () => {
    await denied(`DELETE FROM "AuditEvent"`);
    await denied(`DELETE FROM "AuditEvent" WHERE "action" = 'seed'`);
  });

  it('TRUNCATE falla con permission denied (también en cascada desde TeamUser)', async () => {
    await denied(`TRUNCATE "AuditEvent"`);
    await denied(`TRUNCATE "TeamUser" CASCADE`);
  });

  it('tampoco puede cambiar el esquema ni los permisos', async () => {
    await ddlDenied(`DROP TABLE "AuditEvent"`);
    await ddlDenied(`ALTER TABLE "AuditEvent" DROP COLUMN "action"`);
    await ddlDenied(`CREATE TABLE public.intruso (id int)`);
    // GRANT sin ser dueño no falla (Postgres solo avisa), pero no concede nada.
    await runtime.$executeRawUnsafe(
      `GRANT ALL ON "AuditEvent" TO platform_runtime`,
    );
    const [priv] = await runtime.$queryRaw<{ priv: string }[]>`
      SELECT string_agg(p, ',' ORDER BY p) AS priv
        FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p
       WHERE has_table_privilege('platform_runtime', '"AuditEvent"', p)`;
    expect(priv.priv).toBe('INSERT,SELECT');
    await ddlDenied(
      `CREATE TRIGGER t BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION pg_catalog.suppress_redundant_updates_trigger()`,
    );
  });

  it('la auditoría seguía intacta tras los intentos', async () => {
    await runtime
      .$executeRawUnsafe(`DELETE FROM "AuditEvent"`)
      .catch(() => undefined);
    expect(await owner.auditEvent.count()).toBe(1);
  });

  describe('TeamUser y TeamSession: lo justo para que funcione la API', () => {
    const insertUser = (email = 'rt@example.com') =>
      runtime.$executeRawUnsafe(
        `INSERT INTO "TeamUser" ("id","email","name","passwordHash","role","updatedAt")
         VALUES (gen_random_uuid(), '${email}', 'RT', 'x', 'SUPPORT', now())`,
      );

    it('puede insertar, leer y actualizar columnas de negocio', async () => {
      await insertUser();
      await runtime.$executeRawUnsafe(
        `UPDATE "TeamUser" SET "name" = 'RT2', "failedAttempts" = 3, "active" = false`,
      );
      const [row] = await runtime.$queryRaw<
        { name: string }[]
      >`SELECT "name" FROM "TeamUser"`;
      expect(row.name).toBe('RT2');
    });

    it('UPDATE de "id" falla (permission denied) y la auditoría conserva su actorId', async () => {
      await insertUser();
      const [user] = await owner.$queryRaw<
        { id: string }[]
      >`SELECT "id" FROM "TeamUser"`;
      await owner.$executeRawUnsafe(
        `INSERT INTO "AuditEvent" ("id","action","actorId") VALUES (gen_random_uuid(), 'x.actor', '${user.id}')`,
      );
      await denied(`UPDATE "TeamUser" SET "id" = gen_random_uuid()`);
      await denied(`UPDATE "TeamUser" SET "id" = "id"`);
      const [ev] = await owner.$queryRaw<{ actorId: string }[]>`
        SELECT "actorId" FROM "AuditEvent" WHERE "action" = 'x.actor'`;
      expect(ev.actorId).toBe(user.id);
    });

    it('tampoco puede reescribir email ni createdAt, y no puede borrar usuarios', async () => {
      await insertUser();
      await denied(`UPDATE "TeamUser" SET "email" = 'otro@example.com'`);
      await denied(`UPDATE "TeamUser" SET "createdAt" = now()`);
      await denied(`DELETE FROM "TeamUser"`);
      await denied(`TRUNCATE "TeamUser"`);
    });

    it('ni siquiera el dueño puede cambiar el id de un usuario con auditoría (ON UPDATE RESTRICT)', async () => {
      await insertUser();
      const [user] = await owner.$queryRaw<
        { id: string }[]
      >`SELECT "id" FROM "TeamUser"`;
      await owner.$executeRawUnsafe(
        `INSERT INTO "AuditEvent" ("id","action","actorId") VALUES (gen_random_uuid(), 'x.actor', '${user.id}')`,
      );
      await expect(
        owner.$executeRawUnsafe(
          `UPDATE "TeamUser" SET "id" = gen_random_uuid()`,
        ),
      ).rejects.toThrow(/foreign key|violates|23001|23503/i);
      await expect(
        owner.$executeRawUnsafe(`DELETE FROM "TeamUser"`),
      ).rejects.toThrow(/foreign key|violates|23001|23503/i);
    });

    it('TeamSession: puede crear, revocar y purgar; no cambiar userId/tokenHmac ni vaciar la tabla', async () => {
      await insertUser();
      const [user] = await owner.$queryRaw<
        { id: string }[]
      >`SELECT "id" FROM "TeamUser"`;
      await runtime.$executeRawUnsafe(
        `INSERT INTO "TeamSession" ("id","userId","tokenHmac","stage","expiresAt")
         VALUES (gen_random_uuid(), '${user.id}', 'h1', 'PARTIAL', now())`,
      );
      await runtime.$executeRawUnsafe(
        `UPDATE "TeamSession" SET "revokedAt" = now(), "reauthAt" = now()`,
      );
      await denied(`UPDATE "TeamSession" SET "userId" = gen_random_uuid()`);
      await denied(`UPDATE "TeamSession" SET "tokenHmac" = 'otro'`);
      await denied(`TRUNCATE "TeamSession"`);
      await runtime.$executeRawUnsafe(`DELETE FROM "TeamSession"`);
    });
  });

  describe('Client, Instance y ManagedTenant (T-0005)', () => {
    const TABLES = [
      'Client',
      'Instance',
      'ManagedTenant',
      'InstanceAlert',
    ] as const;
    const privilege = async (table: string, priv: string) => {
      const [row] = await runtime.$queryRawUnsafe<{ ok: boolean }[]>(
        `SELECT has_table_privilege('platform_runtime', '"${table}"', '${priv}') AS ok`,
      );
      return row.ok;
    };
    const colUpdate = async (table: string, column: string) => {
      const [row] = await runtime.$queryRawUnsafe<{ ok: boolean }[]>(
        `SELECT has_column_privilege('platform_runtime', '"${table}"', '${column}', 'UPDATE') AS ok`,
      );
      return row.ok;
    };

    it.each(TABLES)(
      '%s: SELECT e INSERT sí; DELETE, TRUNCATE, REFERENCES y TRIGGER no; UPDATE solo por columnas',
      async (table) => {
        expect(await privilege(table, 'SELECT')).toBe(true);
        expect(await privilege(table, 'INSERT')).toBe(true);
        for (const p of ['DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
          expect([table, p, await privilege(table, p)]).toEqual([
            table,
            p,
            false,
          ]);
        }
        // UPDATE a nivel de tabla: has_table_privilege es true solo si TODAS las columnas; aquí no.
        expect(await privilege(table, 'UPDATE')).toBe(false);
      },
    );

    const FORBIDDEN: Record<string, string[]> = {
      Client: ['id', 'createdAt'],
      Instance: ['id', 'createdAt', 'type', 'clientId'],
      ManagedTenant: [
        'id',
        'createdAt',
        'platformRef',
        'instanceId',
        'ownerEmail',
        'adoptionId',
      ],
      InstanceAlert: ['id', 'instanceId', 'type', 'detail', 'createdAt'],
    };
    const ALLOWED: Record<string, string[]> = {
      Client: [
        'name',
        'taxId',
        'contactName',
        'contactEmail',
        'contactPhone',
        'notes',
        'status',
        'statusReason',
        'deletedAt',
        'updatedAt',
      ],
      Instance: [
        'name',
        'status',
        'timezone',
        'updateDeadlineDays',
        'updateWindow',
        'registrationTokenHash',
        'registrationTokenExpiresAt',
        'statusReason',
        'statusChangedAt',
        'deletedAt',
        'updatedAt',
        // T-0012: clave de instancia, heartbeat y estado deseado.
        'keyHash',
        'previousKeyHash',
        'previousKeyExpiresAt',
        'keyRotationPending',
        'keyRotationRequestedAt',
        'currentVersion',
        'lastContactAt',
        'lastContactIp',
        'lastReportedState',
        'desiredSeq',
        'desiredStateHash',
      ],
      ManagedTenant: [
        'name',
        'status',
        'activationCodeHash',
        'activationCodeExpiresAt',
        'statusReason',
        'statusChangedAt',
        'deletedAt',
        'updatedAt',
        // T-0012: lo que informa el heartbeat y la asignación de cliente.
        'clientId',
        'ownerActivated',
        'reportedActiveUsers',
        'reportedAt',
        'reportedFeatures',
      ],
      InstanceAlert: ['resolvedAt'],
    };

    it.each(TABLES)('%s: sin UPDATE en columnas inmutables', async (table) => {
      for (const col of FORBIDDEN[table]) {
        expect([table, col, await colUpdate(table, col)]).toEqual([
          table,
          col,
          false,
        ]);
      }
    });

    it.each(TABLES)(
      '%s: UPDATE concedido exactamente en las columnas que usa la app',
      async (table) => {
        for (const col of ALLOWED[table]) {
          expect([table, col, await colUpdate(table, col)]).toEqual([
            table,
            col,
            true,
          ]);
        }
        const rows = await runtime.$queryRawUnsafe<{ column_name: string }[]>(
          `SELECT column_name FROM information_schema.columns WHERE table_name = '${table}' AND table_schema = 'public'`,
        );
        const granted: string[] = [];
        for (const r of rows)
          if (await colUpdate(table, r.column_name))
            granted.push(r.column_name);
        expect(granted.sort()).toEqual([...ALLOWED[table]].sort());
      },
    );

    describe('con filas reales', () => {
      let clientId: string;
      let saasId: string;
      let dedId: string;
      let tenantId: string;
      beforeEach(async () => {
        const c = await owner.client.create({ data: { name: 'C' } });
        clientId = c.id;
        const s = await owner.instance.create({
          data: { name: 'S', type: 'SAAS', status: 'ACTIVE' },
        });
        saasId = s.id;
        const d = await owner.instance.create({
          data: { name: 'D', type: 'DEDICATED', clientId },
        });
        dedId = d.id;
        const t = await owner.managedTenant.create({
          data: {
            instanceId: saasId,
            clientId,
            name: 'T',
            platformRef: 'ref-1',
            ownerEmail: 'a@x.es',
          },
        });
        tenantId = t.id;
      });

      it('DELETE y TRUNCATE fallan con permission denied y las filas siguen', async () => {
        for (const table of TABLES) {
          await denied(`DELETE FROM "${table}"`);
          await denied(`TRUNCATE "${table}"`);
        }
        await denied(`TRUNCATE "Client" CASCADE`);
        expect([
          await owner.client.count(),
          await owner.instance.count(),
          await owner.managedTenant.count(),
        ]).toEqual([1, 2, 1]);
      });

      it('UPDATE de id, createdAt, platformRef, type, instanceId, adoptionId y ownerEmail: permission denied', async () => {
        await denied(`UPDATE "Client" SET "id" = gen_random_uuid()::text`);
        await denied(`UPDATE "Client" SET "createdAt" = now()`);
        await denied(`UPDATE "Instance" SET "id" = gen_random_uuid()::text`);
        await denied(`UPDATE "Instance" SET "createdAt" = now()`);
        await denied(
          `UPDATE "Instance" SET "type" = 'SAAS' WHERE "id" = '${dedId}'`,
        );
        await denied(
          `UPDATE "Instance" SET "clientId" = NULL WHERE "id" = '${saasId}'`,
        );
        await denied(
          `UPDATE "ManagedTenant" SET "id" = gen_random_uuid()::text`,
        );
        await denied(`UPDATE "ManagedTenant" SET "createdAt" = now()`);
        await denied(`UPDATE "ManagedTenant" SET "platformRef" = 'otro'`);
        await denied(`UPDATE "ManagedTenant" SET "instanceId" = '${dedId}'`);
        await denied(`UPDATE "ManagedTenant" SET "adoptionId" = 'otro'`);
        await denied(`UPDATE "ManagedTenant" SET "ownerEmail" = 'x@y.es'`);
        const row = await owner.managedTenant.findUnique({
          where: { id: tenantId },
        });
        expect(row).toMatchObject({
          platformRef: 'ref-1',
          instanceId: saasId,
          ownerActivated: false,
        });
        expect(
          (await owner.instance.findUnique({ where: { id: dedId } }))!.type,
        ).toBe('DEDICATED');
      });

      it('sí puede actualizar las columnas de negocio (estado, motivo, hashes de un solo uso)', async () => {
        await runtime.$executeRawUnsafe(
          `UPDATE "Client" SET "name" = 'C2', "status" = 'DELETED', "statusReason" = 'x', "deletedAt" = now(), "updatedAt" = now() WHERE "id" = '${clientId}'`,
        );
        await runtime.$executeRawUnsafe(
          `UPDATE "Instance" SET "registrationTokenHash" = 'h', "registrationTokenExpiresAt" = now(), "status" = 'SUSPENDED', "updatedAt" = now() WHERE "id" = '${dedId}'`,
        );
        await runtime.$executeRawUnsafe(
          `UPDATE "ManagedTenant" SET "activationCodeHash" = NULL, "status" = 'DELETED', "updatedAt" = now() WHERE "id" = '${tenantId}'`,
        );
        expect(
          (await owner.client.findUnique({ where: { id: clientId } }))!.name,
        ).toBe('C2');
        expect(
          (await owner.managedTenant.findUnique({ where: { id: tenantId } }))!
            .status,
        ).toBe('DELETED');
      });

      it('FK RESTRICT: ni el dueño puede borrar un cliente o una instancia con dependientes, ni cambiar su id', async () => {
        const fk = /foreign key|violates|23001|23503/i;
        await expect(
          owner.$executeRawUnsafe(
            `DELETE FROM "Client" WHERE "id" = '${clientId}'`,
          ),
        ).rejects.toThrow(fk);
        await expect(
          owner.$executeRawUnsafe(
            `DELETE FROM "Instance" WHERE "id" = '${saasId}'`,
          ),
        ).rejects.toThrow(fk);
        await expect(
          owner.$executeRawUnsafe(
            `UPDATE "Client" SET "id" = 'otro' WHERE "id" = '${clientId}'`,
          ),
        ).rejects.toThrow(fk);
        await expect(
          owner.$executeRawUnsafe(
            `UPDATE "Instance" SET "id" = 'otro' WHERE "id" = '${saasId}'`,
          ),
        ).rejects.toThrow(fk);
        const rules = await owner.$queryRaw<{ upd: string; del: string }[]>`
          SELECT confupdtype::text AS upd, confdeltype::text AS del FROM pg_constraint
           WHERE contype = 'f' AND conrelid IN ('"Instance"'::regclass, '"ManagedTenant"'::regclass)`;
        expect(rules.length).toBe(3);
        for (const r of rules) expect(r).toEqual({ upd: 'r', del: 'r' });
      });
    });

    describe('índice parcial y CHECK de la SaaS', () => {
      it('existen con su definición (Prisma no los ha borrado)', async () => {
        const [idx] = await owner.$queryRaw<{ def: string }[]>`
          SELECT indexdef AS def FROM pg_indexes WHERE indexname = 'Instance_single_saas_key'`;
        expect(idx.def).toMatch(/UNIQUE/);
        expect(idx.def).toMatch(/WHERE/);
        expect(idx.def).toMatch(/SAAS/);
        expect(idx.def).toMatch(/DELETED/);
        const [chk] = await owner.$queryRaw<{ def: string }[]>`
          SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'Instance_type_client_check'`;
        expect(chk.def).toMatch(/SAAS/);
        expect(chk.def).toMatch(/clientId/);
      });

      it('una segunda SaaS no borrada falla (23505), también con el rol runtime; una borrada no cuenta', async () => {
        await owner.instance.create({
          data: { name: 'S1', type: 'SAAS', status: 'ACTIVE' },
        });
        const insert = (db: PrismaClient, name: string, status: string) =>
          db.$executeRawUnsafe(
            `INSERT INTO "Instance" ("id","name","type","status","updatedAt") VALUES (gen_random_uuid()::text, '${name}', 'SAAS', '${status}', now())`,
          );
        await expect(insert(runtime, 'S2', 'ACTIVE')).rejects.toThrow(
          /23505|unique/i,
        );
        await expect(insert(runtime, 'S3', 'SUSPENDED')).rejects.toThrow(
          /23505|unique/i,
        );
        await expect(
          insert(owner, 'S4', 'PENDING_REGISTRATION'),
        ).rejects.toThrow(/23505|unique/i);
        await insert(runtime, 'Borrada', 'DELETED');
        await insert(runtime, 'Borrada2', 'DELETED');
        // Si la actual se borra, entra otra.
        await owner.$executeRawUnsafe(
          `UPDATE "Instance" SET "status" = 'DELETED' WHERE "name" = 'S1'`,
        );
        await insert(runtime, 'S5', 'ACTIVE');
      });

      it('no se puede "resucitar" una SaaS borrada si ya hay otra viva', async () => {
        const dead = await owner.instance.create({
          data: { name: 'Vieja', type: 'SAAS', status: 'DELETED' },
        });
        await owner.instance.create({
          data: { name: 'Nueva', type: 'SAAS', status: 'ACTIVE' },
        });
        await expect(
          runtime.$executeRawUnsafe(
            `UPDATE "Instance" SET "status" = 'ACTIVE' WHERE "id" = '${dead.id}'`,
          ),
        ).rejects.toThrow(/23505|unique/i);
      });

      it('CHECK: SAAS con cliente y DEDICATED sin cliente fallan; las válidas pasan', async () => {
        const c = await owner.client.create({ data: { name: 'C' } });
        const insert = (
          db: PrismaClient,
          type: string,
          clientId: string | null,
        ) =>
          db.$executeRawUnsafe(
            `INSERT INTO "Instance" ("id","name","type","status","clientId","updatedAt") VALUES (gen_random_uuid()::text, 'X', '${type}', 'DELETED', ${clientId ? `'${clientId}'` : 'NULL'}, now())`,
          );
        await expect(insert(runtime, 'SAAS', c.id)).rejects.toThrow(
          /Instance_type_client_check|23514|check/i,
        );
        await expect(insert(runtime, 'DEDICATED', null)).rejects.toThrow(
          /Instance_type_client_check|23514|check/i,
        );
        await insert(runtime, 'SAAS', null);
        await insert(runtime, 'DEDICATED', c.id);
      });

      it('CHECK también en UPDATE: no se puede quitar el cliente a una dedicada (ni, sin permiso, cambiar su tipo)', async () => {
        const c = await owner.client.create({ data: { name: 'C' } });
        const d = await owner.instance.create({
          data: { name: 'D', type: 'DEDICATED', clientId: c.id },
        });
        await expect(
          owner.$executeRawUnsafe(
            `UPDATE "Instance" SET "clientId" = NULL WHERE "id" = '${d.id}'`,
          ),
        ).rejects.toThrow(/Instance_type_client_check|23514|check/i);
      });
    });
  });

  describe('Plan y License (T-0006)', () => {
    const TABLES = ['Plan', 'License'] as const;
    const FORBIDDEN: Record<string, string[]> = {
      Plan: ['id', 'code', 'createdAt'],
      License: [
        'id',
        'scope',
        'instanceId',
        'tenantId',
        'clientId',
        'createdAt',
      ],
    };
    const ALLOWED: Record<string, string[]> = {
      Plan: [
        'name',
        'features',
        'maxUsers',
        'maxTenants',
        'active',
        'isDefault',
        'updatedAt',
      ],
      License: ['planId', 'featureOverrides', 'updatedAt'],
    };
    const privilege = async (table: string, priv: string) => {
      const [row] = await runtime.$queryRawUnsafe<{ ok: boolean }[]>(
        `SELECT has_table_privilege('platform_runtime', '"${table}"', '${priv}') AS ok`,
      );
      return row.ok;
    };
    const colUpdate = async (table: string, column: string) => {
      const [row] = await runtime.$queryRawUnsafe<{ ok: boolean }[]>(
        `SELECT has_column_privilege('platform_runtime', '"${table}"', '${column}', 'UPDATE') AS ok`,
      );
      return row.ok;
    };

    it.each(TABLES)(
      '%s: SELECT e INSERT sí; DELETE, TRUNCATE, REFERENCES, TRIGGER y UPDATE de tabla no',
      async (table) => {
        expect(await privilege(table, 'SELECT')).toBe(true);
        expect(await privilege(table, 'INSERT')).toBe(true);
        for (const p of [
          'DELETE',
          'TRUNCATE',
          'REFERENCES',
          'TRIGGER',
          'UPDATE',
        ]) {
          expect([table, p, await privilege(table, p)]).toEqual([
            table,
            p,
            false,
          ]);
        }
      },
    );

    it.each(TABLES)('%s: sin UPDATE en columnas inmutables', async (table) => {
      for (const col of FORBIDDEN[table]) {
        expect([table, col, await colUpdate(table, col)]).toEqual([
          table,
          col,
          false,
        ]);
      }
    });

    it.each(TABLES)(
      '%s: UPDATE concedido exactamente en las columnas que usa la app',
      async (table) => {
        const rows = await runtime.$queryRawUnsafe<{ column_name: string }[]>(
          `SELECT column_name FROM information_schema.columns WHERE table_name = '${table}' AND table_schema = 'public'`,
        );
        const granted: string[] = [];
        for (const r of rows)
          if (await colUpdate(table, r.column_name))
            granted.push(r.column_name);
        expect(granted.sort()).toEqual([...ALLOWED[table]].sort());
      },
    );

    describe('con filas reales', () => {
      let planId: string;
      let licenseId: string;
      let instanceId: string;
      let clientId: string;
      beforeEach(async () => {
        const c = await owner.client.create({ data: { name: 'C' } });
        clientId = c.id;
        const d = await owner.instance.create({
          data: { name: 'D', type: 'DEDICATED', clientId },
        });
        instanceId = d.id;
        const plan = await owner.plan.findUniqueOrThrow({
          where: { code: 'BASE' },
        });
        planId = plan.id;
        const l = await owner.license.create({
          data: { scope: 'INSTANCE', planId, instanceId, clientId },
        });
        licenseId = l.id;
      });

      it('DELETE y TRUNCATE fallan con permission denied y las filas siguen', async () => {
        for (const table of TABLES) {
          await denied(`DELETE FROM "${table}"`);
          await denied(`TRUNCATE "${table}"`);
        }
        await denied(`TRUNCATE "Plan" CASCADE`);
        expect(await owner.license.count()).toBe(1);
        expect(await owner.plan.count()).toBeGreaterThanOrEqual(2);
      });

      it('UPDATE de code, id, scope, instanceId, tenantId y clientId: permission denied y nada cambia', async () => {
        await denied(
          `UPDATE "Plan" SET "code" = 'OTRO' WHERE "id" = '${planId}'`,
        );
        await denied(`UPDATE "Plan" SET "id" = gen_random_uuid()::text`);
        await denied(`UPDATE "Plan" SET "createdAt" = now()`);
        await denied(`UPDATE "License" SET "scope" = 'TENANT'`);
        await denied(`UPDATE "License" SET "instanceId" = NULL`);
        await denied(`UPDATE "License" SET "tenantId" = NULL`);
        await denied(`UPDATE "License" SET "clientId" = '${clientId}'`);
        await denied(`UPDATE "License" SET "id" = gen_random_uuid()::text`);
        expect(
          (await owner.plan.findUniqueOrThrow({ where: { id: planId } })).code,
        ).toBe('BASE');
        expect(
          await owner.license.findUniqueOrThrow({ where: { id: licenseId } }),
        ).toMatchObject({
          scope: 'INSTANCE',
          instanceId,
          tenantId: null,
          clientId,
        });
      });

      it('sí puede actualizar las columnas de negocio', async () => {
        await runtime.$executeRawUnsafe(
          `UPDATE "Plan" SET "name" = 'N', "features" = ARRAY['plateLookup']::TEXT[], "maxUsers" = 3, "active" = false, "isDefault" = false, "updatedAt" = now() WHERE "id" = '${planId}'`,
        );
        await runtime.$executeRawUnsafe(
          `UPDATE "License" SET "featureOverrides" = '{"plateLookup": true}'::jsonb, "updatedAt" = now() WHERE "id" = '${licenseId}'`,
        );
        expect(
          (await owner.plan.findUniqueOrThrow({ where: { id: planId } })).name,
        ).toBe('N');
      });

      it('CHECK: código, límites, ámbito/destino y overrides inválidos se rechazan incluso al dueño', async () => {
        const check = /check|23514/i;
        await expect(
          owner.$executeRawUnsafe(
            `INSERT INTO "Plan" ("id","code","name","updatedAt") VALUES ('p1','bad-code','x',now())`,
          ),
        ).rejects.toThrow(check);
        await expect(
          owner.$executeRawUnsafe(
            `UPDATE "Plan" SET "maxUsers" = 0 WHERE "id" = '${planId}'`,
          ),
        ).rejects.toThrow(check);
        await expect(
          owner.$executeRawUnsafe(
            `UPDATE "License" SET "featureOverrides" = '[]'::jsonb WHERE "id" = '${licenseId}'`,
          ),
        ).rejects.toThrow(check);
        await expect(
          owner.$executeRawUnsafe(
            `INSERT INTO "License" ("id","scope","planId","clientId","updatedAt") VALUES ('l2','INSTANCE','${planId}','${clientId}',now())`,
          ),
        ).rejects.toThrow(check);
      });

      it('un solo plan predeterminado y una sola licencia por destino (índices únicos)', async () => {
        await owner.plan.update({
          where: { code: 'BASE' },
          data: { isDefault: true },
        });
        await expect(
          owner.plan.update({
            where: { code: 'COMPLETO' },
            data: { isDefault: true },
          }),
        ).rejects.toThrow(/Unique|23505/i);
        await expect(
          owner.license.create({
            data: { scope: 'INSTANCE', planId, instanceId, clientId },
          }),
        ).rejects.toThrow(/Unique|23505/i);
      });

      it('FK RESTRICT: no se borra un plan con licencias ni una instancia con licencia', async () => {
        const fk = /foreign key|violates|23001|23503/i;
        await expect(
          owner.$executeRawUnsafe(
            `DELETE FROM "Plan" WHERE "id" = '${planId}'`,
          ),
        ).rejects.toThrow(fk);
        await expect(
          owner.$executeRawUnsafe(
            `DELETE FROM "Instance" WHERE "id" = '${instanceId}'`,
          ),
        ).rejects.toThrow(fk);
      });
    });
  });

  it('el rol del runtime no hereda de otro rol con más permisos', async () => {
    const rows = await runtime.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM pg_auth_members m
        JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'platform_runtime'`;
    expect(Number(rows[0].n)).toBe(0);
  });
});
