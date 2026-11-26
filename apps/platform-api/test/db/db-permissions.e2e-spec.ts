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

  it('el rol del runtime no hereda de otro rol con más permisos', async () => {
    const rows = await runtime.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM pg_auth_members m
        JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'platform_runtime'`;
    expect(Number(rows[0].n)).toBe(0);
  });
});
