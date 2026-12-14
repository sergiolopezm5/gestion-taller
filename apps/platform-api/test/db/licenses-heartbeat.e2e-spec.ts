import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import {
  createApp,
  createContractApp,
  ownerDb,
  resetData,
} from './support/app';
import { clock } from './support/clock';
import { TestUser } from './support/fixtures';
import {
  heartbeat,
  registeredInstance,
  verifyDesiredState,
} from './support/contract';
import { call } from './support/http';
import { planByCode } from './support/licenses';
import {
  dbClient,
  dbSaas,
  dbTenant,
  sha256,
  Team,
  team,
} from './support/platform';

type State = Record<string, any>;

describe('licencias en el estado deseado firmado (Postgres real)', () => {
  let panel: INestApplication;
  let contract: INestApplication;
  let db: PrismaClient;
  let t: Team;

  beforeAll(async () => {
    clock.start();
    db = ownerDb();
    panel = await createApp();
    contract = await createContractApp();
  });
  afterAll(async () => {
    await panel.close();
    await contract.close();
    await db.$disconnect();
    clock.stop();
  });
  beforeEach(async () => {
    await resetData(db);
    t = await team(panel, db);
  });

  const put = (path: string, user: TestUser, body: unknown) =>
    call(panel, 'put', path, { cookie: user.cookie, body });
  const lic = (
    planId: string,
    featureOverrides = {},
    reason = 'Cambio de prueba',
  ) => ({
    planId,
    featureOverrides,
    reason,
  });
  const beat = async (creds: {
    instanceId: string;
    key: string;
  }): Promise<State> => {
    const res = await heartbeat(contract, creds).expect(200);
    return verifyDesiredState(res.body.desiredState);
  };

  async function dedicated() {
    const reg = await registeredInstance(contract, db);
    return { creds: { instanceId: reg.instanceId, key: reg.key }, ...reg };
  }

  async function saasWithTenants() {
    const key = randomBytes(32).toString('base64url');
    const saas = await dbSaas(db, { keyHash: sha256(key) });
    const client = await dbClient(db);
    const a = await dbTenant(db, saas.id, client.id, { status: 'ACTIVE' });
    const b = await dbTenant(db, saas.id, client.id, { status: 'ACTIVE' });
    return { saas, client, a, b, creds: { instanceId: saas.id, key } };
  }

  it('dedicada: seq sube con cada cambio de licencia y no se mueve si nada cambia', async () => {
    const d = await dedicated();
    const base = await planByCode(db, 'BASE');
    const comp = await planByCode(db, 'COMPLETO');
    const path = `/instances/${d.instanceId}/license`;

    const s0 = await beat(d.creds);
    expect(s0.license).toBeNull();
    expect((await beat(d.creds)).seq).toBe(s0.seq);

    // alta
    await put(path, t.owner, lic(base.id)).expect(200);
    const s1 = await beat(d.creds);
    expect(s1.seq).toBe(s0.seq + 1);
    expect(s1.license).toEqual({
      plan: 'BASE',
      features: {
        plateLookup: false,
        aiEstimation: false,
        voiceAi: false,
        fluidsLookup: false,
      },
    });
    expect(s1.tenants).toEqual([]);
    expect((await beat(d.creds)).seq).toBe(s1.seq);

    // PUT idéntico: nada cambia
    await put(path, t.owner, lic(base.id, {}, 'Mismo contenido')).expect(200);
    expect((await beat(d.creds)).seq).toBe(s1.seq);

    // sobrescritura
    await put(path, t.owner, lic(base.id, { aiEstimation: true })).expect(200);
    const s2 = await beat(d.creds);
    expect(s2.seq).toBe(s1.seq + 1);
    expect(s2.license.features).toEqual({
      plateLookup: false,
      aiEstimation: true,
      voiceAi: false,
      fluidsLookup: false,
    });

    // cambio de plan
    await put(path, t.owner, lic(comp.id, { aiEstimation: true })).expect(200);
    const s3 = await beat(d.creds);
    expect(s3.seq).toBe(s2.seq + 1);
    expect(s3.license).toEqual({
      plan: 'COMPLETO',
      features: {
        plateLookup: true,
        aiEstimation: true,
        voiceAi: false,
        fluidsLookup: false,
      },
    });

    // editar las features del plan que usa (la sobrescritura se mantiene)
    await call(panel, 'patch', `/plans/${comp.id}`, {
      cookie: t.owner.cookie,
      body: { features: ['aiEstimation'] },
    }).expect(200);
    const s4 = await beat(d.creds);
    expect(s4.seq).toBe(s3.seq + 1);
    expect(s4.license.features).toEqual({
      plateLookup: false,
      aiEstimation: true,
      voiceAi: false,
      fluidsLookup: false,
    });

    // un cambio en el plan que NO afecta a las features firmadas (nombre, límite) no mueve seq
    await call(panel, 'patch', `/plans/${comp.id}`, {
      cookie: t.owner.cookie,
      body: { name: 'Renombrado', maxUsers: 10 },
    }).expect(200);
    expect((await beat(d.creds)).seq).toBe(s4.seq);
  });

  it('editar un plan que ninguna licencia de la instancia usa no mueve seq', async () => {
    const d = await dedicated();
    const base = await planByCode(db, 'BASE');
    const comp = await planByCode(db, 'COMPLETO');
    await put(
      `/instances/${d.instanceId}/license`,
      t.owner,
      lic(base.id),
    ).expect(200);
    const s1 = await beat(d.creds);
    await call(panel, 'patch', `/plans/${comp.id}`, {
      cookie: t.owner.cookie,
      body: { features: [] },
    }).expect(200);
    expect((await beat(d.creds)).seq).toBe(s1.seq);
  });

  it('SaaS: license arriba es null y cada taller lleva la suya; seq sigue a cada taller', async () => {
    const s = await saasWithTenants();
    const base = await planByCode(db, 'BASE');
    const comp = await planByCode(db, 'COMPLETO');
    const s0 = await beat(s.creds);
    expect(s0.license).toBeNull();
    expect(s0.tenants.map((x: State) => x.license)).toEqual([null, null]);

    await put(
      `/instances/${s.saas.id}/tenants/${s.a.id}/license`,
      t.owner,
      lic(comp.id),
    ).expect(200);
    await put(
      `/instances/${s.saas.id}/tenants/${s.b.id}/license`,
      t.owner,
      lic(base.id, { plateLookup: true }),
    ).expect(200);
    const s1 = await beat(s.creds);
    expect(s1.seq).toBe(s0.seq + 1);
    expect(s1.license).toBeNull();
    const byRef = Object.fromEntries(
      s1.tenants.map((x: State) => [x.ref, x.license]),
    );
    expect(byRef[s.a.platformRef]).toEqual({
      plan: 'COMPLETO',
      features: {
        plateLookup: true,
        aiEstimation: true,
        voiceAi: false,
        fluidsLookup: false,
      },
    });
    expect(byRef[s.b.platformRef]).toEqual({
      plan: 'BASE',
      features: {
        plateLookup: true,
        aiEstimation: false,
        voiceAi: false,
        fluidsLookup: false,
      },
    });

    // cambio en un solo taller
    await put(
      `/instances/${s.saas.id}/tenants/${s.b.id}/license`,
      t.owner,
      lic(base.id, { plateLookup: false }),
    ).expect(200);
    const s2 = await beat(s.creds);
    expect(s2.seq).toBe(s1.seq + 1);
    expect((await beat(s.creds)).seq).toBe(s2.seq);

    // el plan que usa un taller cambia sus features
    await call(panel, 'patch', `/plans/${comp.id}`, {
      cookie: t.owner.cookie,
      body: { features: [] },
    }).expect(200);
    const s3 = await beat(s.creds);
    expect(s3.seq).toBe(s2.seq + 1);
    const a = s3.tenants.find((x: State) => x.ref === s.a.platformRef);
    expect(a.license.features).toEqual({
      plateLookup: false,
      aiEstimation: false,
      voiceAi: false,
      fluidsLookup: false,
    });
  });

  it('la licencia automática de un alta llega al estado deseado', async () => {
    const s = await saasWithTenants();
    await db.plan.update({
      where: { code: 'COMPLETO' },
      data: { isDefault: true },
    });
    const s0 = await beat(s.creds);
    const res = await call(panel, 'post', `/instances/${s.saas.id}/tenants`, {
      cookie: t.support.cookie,
      body: {
        name: 'Nuevo',
        clientId: s.client.id,
        ownerEmail: 'n@example.com',
      },
    }).expect(201);
    const s1 = await beat(s.creds);
    expect(s1.seq).toBe(s0.seq + 1);
    const mine = s1.tenants.find((x: State) => x.name === 'Nuevo');
    expect(res.body.license.planCode).toBe('COMPLETO');
    expect(mine.license).toEqual({
      plan: 'COMPLETO',
      features: {
        plateLookup: true,
        aiEstimation: true,
        voiceAi: false,
        fluidsLookup: false,
      },
    });
  });

  it('una instancia no ve licencias de otras: ni de su cliente ni de otras instancias', async () => {
    const a = await dedicated();
    const b = await dedicated();
    const s = await saasWithTenants();
    const comp = await planByCode(db, 'COMPLETO');
    const base = await planByCode(db, 'BASE');
    await put(
      `/instances/${b.instanceId}/license`,
      t.owner,
      lic(comp.id),
    ).expect(200);
    await put(
      `/instances/${s.saas.id}/tenants/${s.a.id}/license`,
      t.owner,
      lic(comp.id),
    ).expect(200);

    const stateA = await beat(a.creds);
    expect(stateA.license).toBeNull();
    expect(stateA.tenants).toEqual([]);
    const stateB = await beat(b.creds);
    expect(stateB.license).toMatchObject({ plan: 'COMPLETO' });

    // un cambio en la licencia de B no mueve el seq de A ni el de la SaaS
    const seqA = stateA.seq;
    const seqS = (await beat(s.creds)).seq;
    await put(
      `/instances/${b.instanceId}/license`,
      t.owner,
      lic(base.id),
    ).expect(200);
    expect((await beat(a.creds)).seq).toBe(seqA);
    expect((await beat(s.creds)).seq).toBe(seqS);

    // un taller de la SaaS con licencia no aparece en una dedicada
    const stateS = await beat(s.creds);
    expect(stateS.tenants.filter((x: State) => x.license).length).toBe(1);
    expect(JSON.stringify(await beat(b.creds))).not.toContain(s.a.platformRef);
  });

  it('el JWS no lleva claves de otro tipo que las del contrato en license', async () => {
    const d = await dedicated();
    const comp = await planByCode(db, 'COMPLETO');
    await put(
      `/instances/${d.instanceId}/license`,
      t.owner,
      lic(comp.id, { plateLookup: false }),
    ).expect(200);
    const state = await beat(d.creds);
    expect(Object.keys(state.license).sort()).toEqual(['features', 'plan']);
    expect(Object.keys(state.license.features).sort()).toEqual([
      'aiEstimation',
      'fluidsLookup',
      'plateLookup',
      'voiceAi',
    ]);
  });
});
