import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import { TestUser } from './support/fixtures';
import { call } from './support/http';
import { allKeys, hashCode, sha256, Team, team } from './support/platform';

interface Seen {
  label: string;
  status: number;
  body: any;
  /** true = respuesta donde SÍ se permite el secreto en claro (alta o regeneración). */
  mayCarrySecret: boolean;
}

/**
 * Recorre todos los endpoints nuevos (GET y escrituras, éxitos y errores) y comprueba que
 * ninguna respuesta lleva claves *hash*, y que el secreto solo aparece en el alta o la regeneración.
 */
describe('ninguna respuesta filtra hashes ni secretos (Postgres real)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let t: Team;
  let seen: Seen[];
  const secrets: string[] = [];
  const hashes = new Set<string>();

  beforeAll(async () => {
    clock.start();
    db = ownerDb();
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
    clock.stop();
  });
  beforeEach(async () => {
    await resetData(db);
    t = await team(app, db);
    seen = [];
    secrets.length = 0;
    hashes.clear();
  });

  async function run(
    method: 'get' | 'post' | 'patch' | 'put',
    path: string,
    user: TestUser,
    opts: {
      body?: unknown;
      query?: Record<string, string | number>;
      secret?: boolean;
    } = {},
  ) {
    const res = await call(app, method, path, {
      cookie: user.cookie,
      body: opts.body ?? (method === 'get' ? undefined : {}),
      query: opts.query,
    });
    seen.push({
      label: `${method.toUpperCase()} ${path} -> ${res.status}`,
      status: res.status,
      body: res.body,
      mayCarrySecret: !!opts.secret,
    });
    if (opts.secret && res.body?.secret) {
      secrets.push(res.body.secret);
      hashes.add(sha256(res.body.secret));
      hashes.add(hashCode(res.body.secret));
    }
    return res;
  }

  it('recorrido completo', async () => {
    const o = t.owner;
    const s = t.support;
    // Altas
    const client = (
      await run('post', '/clients', s, {
        body: { name: 'Cliente', taxId: 'B1' },
      })
    ).body;
    const ded = await run('post', '/instances', s, {
      body: { name: 'Norte', clientId: client.id },
      secret: true,
    });
    const dedId = ded.body.instance.id;
    const saas = await run('post', '/instances/saas', o, {
      body: { name: 'Nube' },
    });
    const saasId = saas.body.instance.id;
    const tn = await run('post', `/instances/${saasId}/tenants`, s, {
      body: { name: 'Taller', clientId: client.id, ownerEmail: 'a@x.es' },
      secret: true,
    });
    const tnId = tn.body.tenant.id;
    // Regeneraciones
    await run('post', `/instances/${dedId}/registration-token`, s, {
      secret: true,
    });
    await run(
      'post',
      `/instances/${saasId}/tenants/${tnId}/activation-code`,
      o,
      { secret: true },
    );
    // Ediciones y transiciones (éxito y error)
    await run('patch', `/clients/${client.id}`, s, { body: { notes: 'nota' } });
    await run('patch', `/instances/${dedId}`, s, {
      body: { updateDeadlineDays: 10 },
    });
    await run('patch', `/instances/${saasId}/tenants/${tnId}`, s, {
      body: { name: 'Taller 2' },
    });
    await run('post', `/instances/${saasId}/tenants/${tnId}/suspend`, o, {
      body: { reason: 'prueba' },
    }); // 409 (PENDING)
    await run('post', `/instances/${dedId}/suspend`, o, {
      body: { reason: 'prueba' },
    }); // 409 (PENDING_REGISTRATION)
    await run('post', `/instances/${saasId}/suspend`, o, {
      body: { reason: 'prueba', confirmName: 'Nube' },
    });
    await run('post', `/instances/${saasId}/reactivate`, o, {
      body: { reason: 'prueba' },
    });
    await run('post', `/instances/${saasId}/tenants`, s, {
      body: { name: 'X', clientId: client.id },
    }); // 400
    await run('post', `/instances/${dedId}/tenants`, s, {
      body: { name: 'X', clientId: client.id, ownerEmail: 'a@x.es' },
    }); // 409
    await run('post', `/clients/${client.id}/delete`, o, {
      body: { reason: 'prueba' },
    }); // 409 pendientes
    await run('post', `/instances/${dedId}/registration-token`, s, {
      secret: true,
    });
    await run('post', `/instances/${dedId}/delete`, o, {
      body: { reason: 'baja' },
    });
    await run('post', `/instances/${dedId}/registration-token`, s); // 409
    await run('post', `/instances/${saasId}/delete`, o, {
      body: { reason: 'baja', confirmName: 'Nube' },
    });
    await run('post', `/clients/${client.id}/delete`, o, {
      body: { reason: 'baja' },
    });
    // Tras las bajas hay hashes anulados: se vuelven a ver todos los GET
    const hashesInDb = async () => {
      for (const r of await db.instance.findMany({
        select: { registrationTokenHash: true },
      })) {
        if (r.registrationTokenHash) hashes.add(r.registrationTokenHash);
      }
    };
    await hashesInDb();

    // GET de todo, con ambos roles y con filtros
    for (const user of [s, o]) {
      await run('get', '/overview', user);
      await run('get', '/clients', user);
      await run('get', '/clients', user, {
        query: { status: 'DELETED', search: 'cli' },
      });
      await run('get', `/clients/${client.id}`, user);
      await run('get', '/instances', user);
      await run('get', '/instances', user, {
        query: { type: 'DEDICATED', clientId: client.id },
      });
      await run('get', '/instances', user, { query: { status: 'DELETED' } });
      for (const id of [dedId, saasId]) {
        await run('get', `/instances/${id}`, user);
        await run('get', `/instances/${id}/tenants`, user);
      }
      await run('get', `/instances/${saasId}/tenants/${tnId}`, user);
      await run('get', '/audit', user, { query: { pageSize: 100 } });
      for (const action of [
        'instance.created',
        'instance.registration_token_issued',
        'tenant.created',
        'tenant.activation_code_issued',
        'client.created',
        'tenant.deleted',
      ]) {
        await run('get', '/audit', user, { query: { action, pageSize: 100 } });
      }
    }

    // Cobertura del recorrido: de verdad se ha visto de todo.
    const getCount = seen.filter((x) => x.label.startsWith('GET')).length;
    expect(getCount).toBeGreaterThanOrEqual(30);
    expect(seen.filter((x) => x.status >= 400).length).toBeGreaterThanOrEqual(
      5,
    );
    expect(secrets.length).toBe(5);
    expect(
      seen.filter((x) => x.mayCarrySecret).every((x) => x.status < 300),
    ).toBe(true);

    // Ficha de auditoría realmente llena (si no, el recorrido no probaría nada).
    const audit = seen.find(
      (x) => x.label.startsWith('GET /audit') && x.body?.total > 10,
    );
    expect(audit).toBeDefined();

    // 1) Ninguna clave contiene "hash" en ninguna respuesta.
    for (const r of seen) {
      expect([r.label, allKeys(r.body).filter((k) => /hash/i.test(k))]).toEqual(
        [r.label, []],
      );
    }
    // 2) El campo secreto solo en alta/regeneración, y solo ahí aparece el valor en claro.
    for (const r of seen) {
      const dump = JSON.stringify(r.body ?? null);
      if (!r.mayCarrySecret) {
        expect([r.label, allKeys(r.body).includes('secret')]).toEqual([
          r.label,
          false,
        ]);
        for (const secret of secrets)
          expect([r.label, dump.includes(secret)]).toEqual([r.label, false]);
      }
      // 3) Ningún valor de hash (ni los guardados ni los calculados) en ninguna respuesta.
      for (const h of hashes)
        expect([r.label, dump.includes(h)]).toEqual([r.label, false]);
    }
    // 4) Las respuestas con secreto lo llevan exactamente una vez y sin hashes (ya cubierto arriba).
    for (const r of seen.filter((x) => x.mayCarrySecret)) {
      expect(JSON.stringify(r.body).split(r.body.secret).length - 1).toBe(1);
    }
    // 5) La auditoría guardada tampoco lleva secretos ni hashes (claves *hash*, secretos, valores).
    const events = await db.auditEvent.findMany();
    expect(events.length).toBeGreaterThan(10);
    const tenantHashes = await db.managedTenant.findMany({
      select: { activationCodeHash: true },
    });
    for (const x of tenantHashes)
      if (x.activationCodeHash) hashes.add(x.activationCodeHash);
    for (const e of events) {
      const dump = JSON.stringify([e.before, e.after]);
      expect([
        e.action,
        allKeys([e.before, e.after])
          .filter((k) => /hash/i.test(k))
          .every((k) => dump.includes(`"${k}":"[FILTRADO]"`)),
      ]).toEqual([e.action, true]);
      for (const secret of secrets)
        expect([e.action, dump.includes(secret)]).toEqual([e.action, false]);
      for (const h of hashes)
        expect([e.action, dump.includes(h)]).toEqual([e.action, false]);
    }
  });

  it('planes y licencias: ninguna respuesta ni auditoría lleva hashes, claves ni JWS', async () => {
    const o = t.owner;
    const client = (await run('post', '/clients', o, { body: { name: 'C' } }))
      .body;
    const ded = await run('post', '/instances', o, {
      body: { name: 'Norte', clientId: client.id },
      secret: true,
    });
    const dedId = ded.body.instance.id;
    const saasId = (
      await run('post', '/instances/saas', o, { body: { name: 'Nube' } })
    ).body.instance.id;
    const tn = await run('post', `/instances/${saasId}/tenants`, o, {
      body: { name: 'T', clientId: client.id, ownerEmail: 'a@x.es' },
      secret: true,
    });
    const tnId = tn.body.tenant.id;
    const plans = (await run('get', '/plans', o)).body;
    const comp = plans.find((p: any) => p.code === 'COMPLETO');
    const created = await run('post', '/plans', o, {
      body: { code: 'NS_1', name: 'Plan NS', features: ['plateLookup'] },
    });
    expect(created.status).toBe(201);
    await run('get', `/plans/${comp.id}`, t.support);
    await run('patch', `/plans/${created.body.id}`, o, {
      body: { name: 'Otro' },
    });
    await run('post', `/plans/${created.body.id}/deactivate`, o);
    await run('post', `/plans/${created.body.id}/reactivate`, o);
    const lic = {
      planId: comp.id,
      featureOverrides: { aiEstimation: false },
      reason: 'prueba',
    };
    const a = await run('put', `/instances/${dedId}/license`, o, { body: lic });
    const b = await run(
      'put',
      `/instances/${saasId}/tenants/${tnId}/license`,
      o,
      { body: lic },
    );
    expect([a.status, b.status]).toEqual([200, 200]);
    await run('put', `/instances/${saasId}/license`, o, { body: lic }); // 409
    for (const u of [t.support, o]) {
      await run('get', `/instances/${dedId}/license`, u);
      await run('get', `/instances/${saasId}/tenants/${tnId}/license`, u);
      await run('get', '/overview', u);
    }
    const mine = seen.filter((x) => /\/license|\/plans/.test(x.label));
    expect(mine.length).toBeGreaterThanOrEqual(10);
    for (const r of mine) {
      const keys = allKeys(r.body);
      expect([
        r.label,
        keys.filter((k) => /hash|secret|jws|token/i.test(k)),
      ]).toEqual([r.label, []]);
      const dump = JSON.stringify(r.body ?? null);
      expect([r.label, /eyJ[A-Za-z0-9_-]{10,}\./.test(dump)]).toEqual([
        r.label,
        false,
      ]);
      for (const s of secrets)
        expect([r.label, dump.includes(s)]).toEqual([r.label, false]);
    }
    const events = await db.auditEvent.findMany({
      where: {
        OR: [
          { action: { startsWith: 'plan.' } },
          { action: { startsWith: 'license.' } },
        ],
      },
    });
    expect(events.length).toBeGreaterThanOrEqual(5);
    for (const e of events) {
      const dump = JSON.stringify([e.before, e.after]);
      expect([
        e.action,
        allKeys([e.before, e.after]).filter((k) =>
          /hash|secret|token|key$/i.test(k),
        ),
      ]).toEqual([e.action, []]);
      for (const s of secrets)
        expect([e.action, dump.includes(s)]).toEqual([e.action, false]);
    }
  });

  it('las claves de secreto en la auditoría de alta y regeneración son solo fechas de caducidad', async () => {
    const c = (await run('post', '/clients', t.owner, { body: { name: 'C' } }))
      .body;
    const d = await run('post', '/instances', t.owner, {
      body: { name: 'N', clientId: c.id },
      secret: true,
    });
    const ev = await db.auditEvent.findFirst({
      where: { action: 'instance.created', entityId: d.body.instance.id },
    });
    expect(Object.keys(ev!.after as object).sort()).toEqual(
      [
        'clientId',
        'expiresAt',
        'name',
        'timezone',
        'type',
        'updateDeadlineDays',
        'updateWindow',
      ].sort(),
    );
    // expiresAt NO debe haberlo filtrado el sanitizador.
    expect((ev!.after as any).expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
