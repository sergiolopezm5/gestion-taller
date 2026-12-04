import {
  ConsoleLogger,
  INestApplication,
  Logger,
  LoggerService,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import * as request from 'supertest';
import {
  createApp,
  createContractApp,
  ownerDb,
  resetData,
} from './support/app';
import {
  HEARTBEAT,
  heartbeat,
  pendingInstance,
  post,
  REGISTER,
  ROTATE,
} from './support/contract';
import { dbTenant, hashKeys } from './support/platform';
import { TEST_PRIVATE_PEM } from '../support/signing';

describe('listeners separados', () => {
  let panel: INestApplication;
  let contract: INestApplication;

  beforeAll(async () => {
    panel = await createApp();
    contract = await createContractApp();
  });
  afterAll(async () => {
    await panel.close();
    await contract.close();
  });

  it('todas las rutas de la app de contrato cuelgan de /v1', () => {
    const router = contract.getHttpAdapter().getInstance()._router;
    const paths: string[] = router.stack
      .filter((layer: any) => layer.route)
      .map((layer: any) => layer.route.path);
    expect(paths.sort()).toEqual([
      '/v1/heartbeat',
      '/v1/register',
      '/v1/rotate-key',
    ]);
  });

  it('el panel no sirve /v1 (404) y la app pública no sirve el panel (404)', async () => {
    for (const path of [REGISTER, HEARTBEAT, ROTATE]) {
      await request(panel.getHttpServer())
        .post(path)
        .set('X-Platform-Request', '1')
        .send({})
        .expect(404);
    }
    for (const [method, path] of [
      ['post', '/auth/login'],
      ['get', '/instances'],
      ['get', '/overview'],
      ['get', '/health'],
    ] as const) {
      await request(contract.getHttpServer())[method](path).expect(404);
    }
  });
});

class Capture implements LoggerService {
  lines: string[] = [];
  log = (m: unknown) => void this.lines.push(String(m));
  error = (m: unknown, ...rest: unknown[]) =>
    void this.lines.push([m, ...rest].map(String).join(' '));
  warn = this.log;
  debug = this.log;
  verbose = this.log;
}

describe('ninguna respuesta ni log de /v1 filtra secretos', () => {
  let app: INestApplication;
  let db: PrismaClient;
  const capture = new Capture();
  const out: string[] = [];
  const spies: jest.SpyInstance[] = [];

  beforeAll(async () => {
    db = ownerDb();
    app = await createContractApp();
    Logger.overrideLogger(capture);
    for (const stream of [process.stdout, process.stderr]) {
      spies.push(
        jest.spyOn(stream, 'write').mockImplementation(((chunk: unknown) => {
          out.push(String(chunk));
          return true;
        }) as never),
      );
    }
  });
  afterAll(async () => {
    spies.forEach((s) => s.mockRestore());
    Logger.overrideLogger(new ConsoleLogger());
    await app.close();
    await db.$disconnect();
  });
  beforeEach(() => resetData(db));

  it('claves de instancia solo en register/rotate; nunca keyHash ni la privada de firma', async () => {
    const { instance, token, client } = await pendingInstance(db);
    const reg = await post(app, REGISTER, {
      body: { registrationToken: token },
    }).expect(200);
    const key: string = reg.body.instanceKey;
    const creds = { instanceId: instance.id, key };
    await dbTenant(db, instance.id, client.id);
    const wrong = 'W'.repeat(43);
    const responses = [
      await heartbeat(app, creds).expect(200),
      await heartbeat(app, { instanceId: instance.id, key: wrong }).expect(401),
      await post(app, HEARTBEAT, { ...creds, body: { nonce: '<b>' } }).expect(
        400,
      ),
      await post(app, ROTATE, creds).expect(403),
      await post(app, '/v1/nada').expect(404),
    ];
    await db.instance.update({
      where: { id: instance.id },
      data: { keyRotationPending: true },
    });
    const rotate = await post(app, ROTATE, creds).expect(200);
    const next: string = rotate.body.instanceKey;
    responses.push(
      await heartbeat(app, { instanceId: instance.id, key: next }),
    );

    const row = await db.instance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    const hashes = [row.keyHash!, row.previousKeyHash!];
    const privateBody = readFileSync(TEST_PRIVATE_PEM, 'utf8')
      .split('\n')
      .filter((l) => l && !l.startsWith('-----'))
      .join('');
    const forbidden = [key, next, wrong, ...hashes, privateBody];

    for (const res of responses) {
      const text = JSON.stringify(res.body) + JSON.stringify(res.headers);
      for (const secret of forbidden) expect(text).not.toContain(secret);
      expect(hashKeys(res.body).filter((k) => /key/i.test(k))).toEqual([]);
      expect(text).not.toMatch(/PRIVATE KEY/);
    }
    // el JWS firmado decodificado tampoco lleva claves ni hashes de clave
    const jws = responses[0].body.desiredState as string;
    const payload = Buffer.from(jws.split('.')[1], 'base64url').toString();
    for (const secret of forbidden) expect(payload).not.toContain(secret);
    expect(payload).not.toMatch(/keyHash|previousKeyHash/i);

    const logged = [...capture.lines, ...out].join('\n');
    for (const secret of forbidden) expect(logged).not.toContain(secret);
    // el registro y la rotación sí devuelven su clave, una vez
    expect(JSON.stringify(reg.body).split(key)).toHaveLength(2);
    expect(JSON.stringify(rotate.body).split(next)).toHaveLength(2);
    // auditoría: tampoco
    const audit = JSON.stringify(await db.auditEvent.findMany());
    for (const secret of [key, next, ...hashes, privateBody]) {
      expect(audit).not.toContain(secret);
    }
  });
});
