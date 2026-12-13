import {
  CanActivate,
  Controller,
  ExecutionContext,
  INestApplication,
  Injectable,
  Logger,
  ConsoleLogger,
  Post,
  Req,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { APP_INTERCEPTOR, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import * as request from 'supertest';
import * as webpush from 'web-push';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { PushCleanupService } from './push-cleanup.service';
import { PushFlushInterceptor } from './push-flush.interceptor';
import { PushSenderService } from './push-sender.service';
import { PushStatusAlertService } from './push-status-alert.service';
import { PushController } from './push.controller';
import { PushService } from './push.service';
import { validKeys } from './testing/fake-push-prisma';
import { buildPush, ENABLED_ENV, settle } from './testing/push-harness';

/** Autenticación simulada: el usuario del JWT viaja en una cabecera de test. */
@Injectable()
class FakeJwtGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const raw = req.headers['x-test-user'];
    if (!raw) return false;
    req.user = JSON.parse(String(raw));
    return true;
  }
}

/** Controlador de prueba: encola un aviso y luego falla. */
@Controller('qa')
@UseGuards(JwtAuthGuard)
class ExplodingController {
  constructor(private readonly push: PushService) {}
  @Post('ok')
  ok(@Req() req: any) {
    this.push.enqueue({
      tenantId: req.user.tenantId,
      kind: 'ASSISTANT_RESULT',
      recipientUserIds: ['rec'],
    });
    return { ok: true };
  }
  @Post('boom')
  boom(@Req() req: any) {
    this.push.enqueue({
      tenantId: req.user.tenantId,
      kind: 'ASSISTANT_RESULT',
      recipientUserIds: ['rec'],
    });
    throw new BadRequestException('fallo tras encolar');
  }
}

const ROLES = [
  'SUPERADMIN',
  'ADMIN',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'MECHANIC',
];
const asUser = (userId: string, tenantId = 't1', role = 'MECHANIC') =>
  JSON.stringify({ userId, tenantId, role });
const ep = (id: string) => `https://fcm.googleapis.com/fcm/send/${id}`;
const body = (id: string, seed = 1) => ({
  endpoint: ep(id),
  keys: validKeys(seed),
});

async function boot(env: Record<string, string | undefined> = ENABLED_ENV) {
  const t = buildPush(env);
  const moduleRef = await Test.createTestingModule({
    controllers: [PushController, ExplodingController],
    providers: [
      { provide: PushService, useValue: t.push },
      { provide: 'PUSH_SUBS', useValue: t.subscriptions },
      {
        provide: (await import('./push-subscriptions.service'))
          .PushSubscriptionsService,
        useValue: t.subscriptions,
      },
      {
        provide: (await import('./push-preferences.service'))
          .PushPreferencesService,
        useValue: t.preferences,
      },
      { provide: APP_INTERCEPTOR, useValue: new PushFlushInterceptor(t.push) },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useClass(FakeJwtGuard)
    .compile();
  const app: INestApplication = moduleRef.createNestApplication();
  await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
  return { t, app, http: () => request(app.getHttpServer()) };
}

describe('PushController por HTTP (RolesGuard real, JWT simulado)', () => {
  let ctx: Awaited<ReturnType<typeof boot>>;
  beforeEach(async () => {
    ctx = await boot();
    ROLES.forEach((role) => {
      ctx.t.db.addUser({ id: `u-${role}`, tenantId: 't1', role });
    });
    ctx.t.db.addUser({ id: 'rec', tenantId: 't1', role: 'RECEPTIONIST' });
    ctx.t.db.addUser({ id: 'b1', tenantId: 't2', role: 'MECHANIC' });
  });
  afterEach(() => ctx.app.close());

  it.each(ROLES)(
    'el rol %s puede suscribirse (201) y ver config',
    async (role) => {
      const i = ROLES.indexOf(role) + 1;
      await ctx
        .http()
        .post('/push/subscriptions')
        .set('x-test-user', asUser(`u-${role}`, 't1', role))
        .send(body(`dev-${role}`, i))
        .expect(201);
      expect(ctx.t.db.pushSubscription.rows).toHaveLength(1);
      expect(ctx.t.db.pushSubscription.rows[0]).toMatchObject({
        tenantId: 't1',
        userId: `u-${role}`,
      });
      await ctx
        .http()
        .get('/push/config')
        .set('x-test-user', asUser(`u-${role}`, 't1', role))
        .expect(200);
    },
  );

  it('sin JWT → 403 de la guardia de auth (no entra nadie anónimo)', async () => {
    await ctx.http().post('/push/subscriptions').send(body('x')).expect(403);
  });

  it('todos los handlers declaran @Roles con los 4 roles de §6.3 y RolesGuard deja pasar a los 5', () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);
    const proto = PushController.prototype as any;
    const handlers = Object.getOwnPropertyNames(proto).filter(
      (n) => n !== 'constructor',
    );
    expect(handlers.length).toBeGreaterThanOrEqual(9);
    for (const name of handlers) {
      const roles = reflector.get<string[]>(ROLES_KEY, proto[name]);
      expect([...(roles ?? [])].sort()).toEqual(
        ['ADMIN', 'ADMINISTRATION', 'MECHANIC', 'RECEPTIONIST'].sort(),
      );
      for (const role of ROLES) {
        const c = {
          getHandler: () => proto[name],
          getClass: () => PushController,
          switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
        } as unknown as ExecutionContext;
        expect(guard.canActivate(c)).toBe(true);
      }
    }
  });

  it('PUT /push/preferences: ASSISTANT_APPROVAL_PENDING siendo MECHANIC → 400; siendo ADMIN → 200', async () => {
    const put = (u: string, role: string) =>
      ctx
        .http()
        .put('/push/preferences')
        .set('x-test-user', asUser(u, 't1', role))
        .send({
          items: [{ kind: 'ASSISTANT_APPROVAL_PENDING', enabled: false }],
        });
    await put('u-MECHANIC', 'MECHANIC').expect(400);
    expect(ctx.t.db.userPushPreference.rows).toHaveLength(0);
    await put('u-ADMIN', 'ADMIN').expect(200);
  });

  it('PUT /push/preferences con un JWT vivo de usuario borrado → 401; también POST /push/subscriptions', async () => {
    await ctx
      .http()
      .put('/push/preferences')
      .set('x-test-user', asUser('borrado'))
      .send({ items: [{ kind: 'ASSISTANT_RESULT', enabled: false }] })
      .expect(401);
    await ctx
      .http()
      .post('/push/subscriptions')
      .set('x-test-user', asUser('borrado'))
      .send(body('z'))
      .expect(401);
    expect(ctx.t.db.pushSubscription.rows).toHaveLength(0);
  });

  it('body inválido → 400 (keys como string, sin keys, campo extra se ignora)', async () => {
    const as = asUser('u-MECHANIC');
    await ctx
      .http()
      .post('/push/subscriptions')
      .set('x-test-user', as)
      .send({ endpoint: ep('a'), keys: 'x' })
      .expect(400);
    await ctx
      .http()
      .post('/push/subscriptions')
      .set('x-test-user', as)
      .send({ endpoint: ep('a') })
      .expect(400);
    await ctx
      .http()
      .post('/push/subscriptions')
      .set('x-test-user', as)
      .send({ endpoint: 'https://evil.example.com/x', keys: validKeys() })
      .expect(400);
    await ctx
      .http()
      .put('/push/preferences')
      .set('x-test-user', as)
      .send({ items: [{ kind: 'NOPE', enabled: true }] })
      .expect(400);
  });

  describe('aislamiento entre usuarios y talleres', () => {
    beforeEach(() => {
      const rows = ctx.t.db.pushSubscription.rows;
      rows.push(
        {
          id: '11111111-1111-4111-8111-111111111111',
          tenantId: 't1',
          userId: 'u-MECHANIC',
          endpoint: ep('mine'),
          endpointHost: 'fcm.googleapis.com',
          ...validKeys(1),
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          tenantId: 't1',
          userId: 'rec',
          endpoint: ep('rec'),
          endpointHost: 'fcm.googleapis.com',
          ...validKeys(2),
        },
        {
          id: '33333333-3333-4333-8333-333333333333',
          tenantId: 't2',
          userId: 'b1',
          endpoint: ep('b1'),
          endpointHost: 'fcm.googleapis.com',
          ...validKeys(3),
        },
      );
    });

    it('GET /push/subscriptions: solo lo propio y sin endpoint ni claves', async () => {
      const res = await ctx
        .http()
        .get('/push/subscriptions')
        .set('x-test-user', asUser('u-MECHANIC'))
        .expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].id).toBe('11111111-1111-4111-8111-111111111111');
      const text = JSON.stringify(res.body);
      for (const s of ['endpoint', 'p256dh', 'auth', 'fcm.googleapis.com'])
        expect(text).not.toContain(s);
    });

    it.each([
      ['otro usuario del mismo taller', '22222222-2222-4222-8222-222222222222'],
      ['usuario de otro taller', '33333333-3333-4333-8333-333333333333'],
      ['id inexistente', '44444444-4444-4444-8444-444444444444'],
    ])('DELETE /:id de %s → 404 y la fila sigue', async (_n, id) => {
      const before = ctx.t.db.pushSubscription.rows.length;
      await ctx
        .http()
        .delete(`/push/subscriptions/${id}`)
        .set('x-test-user', asUser('u-MECHANIC'))
        .expect(404);
      expect(ctx.t.db.pushSubscription.rows).toHaveLength(before);
    });

    it('DELETE /:id que no es UUID → 400; el suyo → 200 y se borra', async () => {
      await ctx
        .http()
        .delete('/push/subscriptions/no-es-uuid')
        .set('x-test-user', asUser('u-MECHANIC'))
        .expect(400);
      await ctx
        .http()
        .delete('/push/subscriptions/11111111-1111-4111-8111-111111111111')
        .set('x-test-user', asUser('u-MECHANIC'))
        .expect(200);
      expect(ctx.t.db.pushSubscription.rows).toHaveLength(2);
    });

    it('DELETE /push/subscriptions/all va antes de :id (no cae en ParseUUIDPipe) y solo borra lo propio', async () => {
      const proto = PushController.prototype as any;
      const order = Object.getOwnPropertyNames(proto);
      expect(order.indexOf('removeAll')).toBeLessThan(
        order.indexOf('removeOne'),
      );
      await ctx
        .http()
        .delete('/push/subscriptions/all')
        .set('x-test-user', asUser('u-MECHANIC'))
        .expect(200);
      expect(
        ctx.t.db.pushSubscription.rows.map((r) => r.userId).sort(),
      ).toEqual(['b1', 'rec']);
    });

    it('DELETE /push/subscriptions por endpoint ajeno (otro usuario o taller): ok pero no borra', async () => {
      for (const e of [ep('rec'), ep('b1')])
        await ctx
          .http()
          .delete('/push/subscriptions')
          .set('x-test-user', asUser('u-MECHANIC'))
          .send({ endpoint: e })
          .expect(200);
      expect(ctx.t.db.pushSubscription.rows).toHaveLength(3);
      await ctx
        .http()
        .delete('/push/subscriptions')
        .set('x-test-user', asUser('u-MECHANIC'))
        .send({ endpoint: ep('mine') })
        .expect(200);
      expect(ctx.t.db.pushSubscription.rows).toHaveLength(2);
    });

    it('un usuario del taller 2 no puede borrar por :id lo del taller 1', async () => {
      await ctx
        .http()
        .delete('/push/subscriptions/11111111-1111-4111-8111-111111111111')
        .set('x-test-user', asUser('b1', 't2'))
        .expect(404);
      expect(ctx.t.db.pushSubscription.rows).toHaveLength(3);
    });
  });

  it('excepción en el controlador tras encolar: no se envía nada (de punta a punta)', async () => {
    ctx.t.db.pushSubscription.rows.push({
      id: 's-rec',
      tenantId: 't1',
      userId: 'rec',
      endpoint: ep('rec'),
      endpointHost: 'fcm.googleapis.com',
      ...validKeys(2),
    });
    const admin = asUser('u-ADMIN', 't1', 'ADMIN');
    await ctx.http().post('/qa/boom').set('x-test-user', admin).expect(400);
    await settle(ctx.t.sender);
    expect(ctx.t.client.sendNotification).not.toHaveBeenCalled();
    // Control: sin excepción, el mismo aviso sí sale.
    await ctx.http().post('/qa/ok').set('x-test-user', admin).expect(201);
    await settle(ctx.t.sender);
    expect(ctx.t.client.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('POST /push/test responde antes que un envío de 5 s', async () => {
    let release!: () => void;
    ctx.t.client.sendNotification.mockImplementation(
      () => new Promise((r) => (release = () => r({ statusCode: 201 }))),
    );
    ctx.t.db.pushSubscription.rows.push({
      id: 'sx',
      tenantId: 't1',
      userId: 'u-MECHANIC',
      endpoint: ep('mine'),
      endpointHost: 'fcm.googleapis.com',
      ...validKeys(1),
    });
    const started = Date.now();
    const res = await ctx
      .http()
      .post('/push/test')
      .set('x-test-user', asUser('u-MECHANIC'))
      .expect(201);
    expect(res.body).toEqual({ sent: 1 });
    expect(Date.now() - started).toBeLessThan(1500);
    await new Promise((r) => setImmediate(r));
    expect(ctx.t.client.sendNotification).toHaveBeenCalledTimes(1);
    release();
    await ctx.t.sender.idle();
  });
});

describe('sin VAPID: cero llamadas a web-push por ningún camino', () => {
  it('HTTP (config, suscribir, probar), disparadores, cron y limpieza', async () => {
    const real = jest
      .spyOn(webpush, 'sendNotification')
      .mockResolvedValue({ statusCode: 201 } as any);
    const { t, app, http } = await boot({});
    try {
      // Mismo cableado de producción, pero con el cliente real de web-push espiado.
      const sender = new PushSenderService(
        t.db as any,
        t.config,
        webpush as any,
      );
      const push = new PushService(t.db as any, t.config, sender);
      t.db.addUser({ id: 'u1', tenantId: 't1', role: 'MECHANIC' });
      t.db.pushSubscription.rows.push({
        id: 's1',
        tenantId: 't1',
        userId: 'u1',
        endpoint: ep('u1'),
        endpointHost: 'fcm.googleapis.com',
        ...validKeys(1),
      });
      const as = asUser('u1');
      const cfg = await http()
        .get('/push/config')
        .set('x-test-user', as)
        .expect(200);
      expect(cfg.body).toEqual({ enabled: false, vapidPublicKey: null });
      await http()
        .post('/push/subscriptions')
        .set('x-test-user', as)
        .send(body('n'))
        .expect(503);
      await http().post('/push/test').set('x-test-user', as).expect(503);

      for (const kind of [
        'ASSISTANT_APPROVAL_PENDING',
        'ASSISTANT_RESULT',
        'MECHANIC_ASSIGNMENT',
        'STATUS_TIME_ALERT',
      ] as const) {
        push.enqueue({ tenantId: 't1', kind, recipientUserIds: ['u1'] });
        push.enqueueBatch('t1', [
          { tenantId: 't1', kind, recipientUserIds: ['u1'] },
        ]);
      }
      await push
        .dispatch(
          [
            {
              tenantId: 't1',
              kind: 'ASSISTANT_RESULT',
              recipientUserIds: ['u1'],
            },
          ],
          't1',
          undefined,
        )
        .catch(() => undefined);
      sender.enqueue([
        {
          subscription: {
            id: 's1',
            tenantId: 't1',
            endpoint: ep('u1'),
            ...validKeys(1),
          },
          kind: 'TEST',
          payload: '{}',
        },
      ]);

      t.db.workOrderColumn.rows.push({
        id: 'c',
        tenantId: 't1',
        mappedStatus: 'IN_PROGRESS',
        alertAfterMinutes: 1,
      });
      t.db.workOrder.rows.push({
        id: 'o',
        tenantId: 't1',
        status: 'IN_PROGRESS',
        invoicedAt: null,
        statusChangedAt: new Date(Date.now() - 5 * 60_000),
      });
      const cron = new PushStatusAlertService(t.db as any, push);
      await cron.handleCron();
      await new PushCleanupService(t.db as any).cleanup(new Date());

      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      await sender.idle();
      expect(real).not.toHaveBeenCalled();
      expect(t.client.sendNotification).not.toHaveBeenCalled();
      expect(t.db.workOrderStatusAlertPush.rows).toHaveLength(0);
    } finally {
      await app.close();
      real.mockRestore();
    }
  });
});

describe('destinatario con su rol ACTUAL', () => {
  it('un ex-ADMIN bajado a MECHANIC no recibe ASSISTANT_APPROVAL_PENDING aunque tenga preferencia guardada', async () => {
    const t = buildPush();
    t.db.addUser({ id: 'x', tenantId: 't1', role: 'MECHANIC' }); // ya bajado
    t.db.addUser({ id: 'adm', tenantId: 't1', role: 'ADMIN' });
    for (const [i, id] of ['x', 'adm'].entries())
      t.db.pushSubscription.rows.push({
        id: `s-${id}`,
        tenantId: 't1',
        userId: id,
        endpoint: ep(id),
        endpointHost: 'fcm.googleapis.com',
        ...validKeys(i + 1),
      });
    t.db.userPushPreference.rows.push({
      tenantId: 't1',
      userId: 'x',
      kind: 'ASSISTANT_APPROVAL_PENDING',
      enabled: true,
    });
    await t.push.dispatch(
      [
        {
          tenantId: 't1',
          kind: 'ASSISTANT_APPROVAL_PENDING',
          recipientUserIds: ['x', 'adm'],
        },
      ],
      't1',
      undefined,
    );
    await settle(t.sender);
    const to = t.client.sendNotification.mock.calls.map(
      (c: any) => c[0].endpoint,
    );
    expect(to).toEqual([ep('adm')]);
  });

  it.each([
    'ASSISTANT_APPROVAL_PENDING',
    'ASSISTANT_RESULT',
    'MECHANIC_ASSIGNMENT',
    'STATUS_TIME_ALERT',
  ] as const)(
    'preferencia desactivada de %s: no se envía, y las de otros kind no la afectan',
    async (kind) => {
      const t = buildPush();
      // SUPERADMIN con isSchedulable aplica a los 4 kind.
      t.db.addUser({
        id: 'u',
        tenantId: 't1',
        role: 'SUPERADMIN',
        isSchedulable: true,
      });
      t.db.pushSubscription.rows.push({
        id: 's',
        tenantId: 't1',
        userId: 'u',
        endpoint: ep('u'),
        endpointHost: 'fcm.googleapis.com',
        ...validKeys(1),
      });
      t.db.userPushPreference.rows.push({
        tenantId: 't1',
        userId: 'u',
        kind,
        enabled: false,
      });
      await t.push.dispatch(
        [
          'ASSISTANT_APPROVAL_PENDING',
          'ASSISTANT_RESULT',
          'MECHANIC_ASSIGNMENT',
          'STATUS_TIME_ALERT',
        ].map((k) => ({
          tenantId: 't1',
          kind: k as any,
          recipientUserIds: ['u'],
        })),
        't1',
        undefined,
      );
      await settle(t.sender);
      const kinds = t.client.sendNotification.mock.calls.map(
        (c: any) => JSON.parse(c[1]).kind,
      );
      expect(kinds).toHaveLength(3);
      expect(kinds).not.toContain(kind);
    },
  );
});

describe('dispatch no cruza tenants', () => {
  it('con el tenant de la petición no resuelve usuarios ni suscripciones de otro tenant', async () => {
    const t = buildPush();
    t.db.addUser({ id: 'a', tenantId: 't1', role: 'MECHANIC' });
    t.db.addUser({ id: 'b', tenantId: 't2', role: 'MECHANIC' });
    for (const [id, tenantId] of [
      ['a', 't1'],
      ['b', 't2'],
    ])
      t.db.pushSubscription.rows.push({
        id: `s-${id}`,
        tenantId,
        userId: id,
        endpoint: ep(id),
        endpointHost: 'fcm.googleapis.com',
        ...validKeys(1),
      });
    await t.push.dispatch(
      [
        {
          tenantId: 't1',
          kind: 'ASSISTANT_RESULT',
          recipientUserIds: ['a', 'b'],
        },
      ],
      't1',
      undefined,
    );
    await settle(t.sender);
    expect(
      t.client.sendNotification.mock.calls.map((c: any) => c[0].endpoint),
    ).toEqual([ep('a')]);
    for (const table of [
      t.db.user,
      t.db.userPushPreference,
      t.db.pushSubscription,
    ])
      for (const [arg] of table.findMany.mock.calls as any[])
        expect(arg.where.tenantId).toBe('t1');
  });
});

describe('reasignación D-270 de punta a punta por HTTP', () => {
  it('A (taller 1) y B (taller 2) con las mismas claves → una fila de B; un aviso a A no llega', async () => {
    const { t, app, http } = await boot();
    try {
      t.db.addUser({ id: 'A', tenantId: 't1', role: 'MECHANIC' });
      t.db.addUser({ id: 'B', tenantId: 't2', role: 'MECHANIC' });
      await http()
        .post('/push/subscriptions')
        .set('x-test-user', asUser('A', 't1'))
        .send(body('shared', 7))
        .expect(201);
      t.db.pushSubscription.rows[0].failureCount = 4;
      await http()
        .post('/push/subscriptions')
        .set('x-test-user', asUser('B', 't2'))
        .send(body('shared', 7))
        .expect(201);
      expect(t.db.pushSubscription.rows).toHaveLength(1);
      expect(t.db.pushSubscription.rows[0]).toMatchObject({
        userId: 'B',
        tenantId: 't2',
        failureCount: 0,
      });
      await t.push.dispatch(
        [{ tenantId: 't1', kind: 'ASSISTANT_RESULT', recipientUserIds: ['A'] }],
        't1',
        undefined,
      );
      await settle(t.sender);
      expect(t.client.sendNotification).not.toHaveBeenCalled();
      // Claves distintas → 409 y la fila de B queda intacta.
      await http()
        .post('/push/subscriptions')
        .set('x-test-user', asUser('A', 't1'))
        .send(body('shared', 9))
        .expect(409);
      expect(t.db.pushSubscription.rows[0]).toMatchObject({
        userId: 'B',
        tenantId: 't2',
      });
    } finally {
      await app.close();
    }
  });
});

describe('cascada al borrar un usuario (schema y migración)', () => {
  const root = join(__dirname, '..', '..', 'prisma');
  const schema = readFileSync(join(root, 'schema.prisma'), 'utf8');
  const model = (name: string) =>
    schema.match(new RegExp(`model ${name} \\{[\\s\\S]*?\\n\\}`))![0];

  it.each(['PushSubscription', 'UserPushPreference'])(
    '%s: la relación con User es onDelete: Cascade',
    (name) => {
      const userRel = model(name)
        .split('\n')
        .find((l) => /^\s*user\s+User\s/.test(l))!;
      expect(userRel).toContain('onDelete: Cascade');
    },
  );

  it('la migración crea las dos FK a User con ON DELETE CASCADE', () => {
    const dir = readdirSync(join(root, 'migrations')).find((d) =>
      d.endsWith('_push_notifications'),
    )!;
    const sql = readFileSync(
      join(root, 'migrations', dir, 'migration.sql'),
      'utf8',
    );
    for (const table of ['PushSubscription', 'UserPushPreference']) {
      const fk = sql
        .split(';')
        .find(
          (s) =>
            s.includes(`ALTER TABLE "${table}"`) &&
            s.includes('FOREIGN KEY ("userId")'),
        );
      expect(fk).toBeDefined();
      expect(fk).toContain('ON DELETE CASCADE');
    }
  });
});

describe('Logger: ningún método de Logger escribe datos sensibles', () => {
  const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/TOKEN-SECRETO-987';
  const EVIL = 'https://evil.example.org/fcm/send/EVIL-TOKEN-555';
  const keys = validKeys(6);
  const TITLE = 'TITULO-SECRETO-XYZ';
  const BODY = 'CUERPO-SECRETO-XYZ';
  const PAYLOAD = JSON.stringify({ v: 1, title: TITLE, body: BODY });

  function spyAll(lines: string[]) {
    const names = [
      'log',
      'warn',
      'error',
      'debug',
      'verbose',
      'fatal',
    ] as const;
    const sink = (...a: unknown[]) =>
      lines.push(
        a
          .map((x) =>
            x instanceof Error
              ? `${x.message} ${x.stack}`
              : (JSON.stringify(x) ?? String(x)),
          )
          .join(' '),
      );
    const spies: jest.SpyInstance[] = [];
    for (const n of names) {
      spies.push(
        jest.spyOn(Logger.prototype, n as any).mockImplementation(sink as any),
      );
      spies.push(jest.spyOn(Logger, n as any).mockImplementation(sink as any));
      spies.push(
        jest
          .spyOn(ConsoleLogger.prototype, n as any)
          .mockImplementation(sink as any),
      );
    }
    spies.push(
      jest
        .spyOn(process.stdout, 'write')
        .mockImplementation(((s: any) => (lines.push(String(s)), true)) as any),
      jest
        .spyOn(process.stderr, 'write')
        .mockImplementation(((s: any) => (lines.push(String(s)), true)) as any),
    );
    return () => spies.forEach((s) => s.mockRestore());
  }

  const wpError = (statusCode?: number) =>
    Object.assign(
      new Error(`Received unexpected response code ${ENDPOINT} ${PAYLOAD}`),
      {
        name: 'WebPushError',
        statusCode,
        endpoint: ENDPOINT,
        body: `eco ${ENDPOINT} ${keys.auth} ${BODY}`,
        headers: { authorization: `vapid ${keys.p256dh}`, 'x-eco': PAYLOAD },
      },
    );

  it.each([
    ['201', undefined],
    ['400', wpError(400)],
    ['413', wpError(413)],
    ['500', wpError(500)],
    ['429', wpError(429)],
    ['404', wpError(404)],
    [
      'timeout',
      Object.assign(new Error(`timeout ${ENDPOINT}`), { code: 'ETIMEDOUT' }),
    ],
  ])('envío con resultado %s', async (_n, err) => {
    const t = buildPush();
    t.db.pushSubscription.rows.push({
      id: 's1',
      tenantId: 't1',
      userId: 'u1',
      endpoint: ENDPOINT,
      endpointHost: 'fcm.googleapis.com',
      ...keys,
    });
    const lines: string[] = [];
    const restore = spyAll(lines);
    try {
      if (err) t.client.sendNotification.mockRejectedValueOnce(err);
      t.sender.enqueue([
        {
          subscription: {
            id: 's1',
            tenantId: 't1',
            endpoint: ENDPOINT,
            ...keys,
          },
          kind: 'MECHANIC_ASSIGNMENT',
          payload: PAYLOAD,
        },
      ]);
      await t.sender.idle();
    } finally {
      restore();
    }
    const text = lines.join('\n');
    for (const secret of [
      'TOKEN-SECRETO',
      ENDPOINT,
      keys.p256dh,
      keys.auth,
      TITLE,
      BODY,
      PAYLOAD,
    ])
      expect(text).not.toContain(secret);
  });

  it('suscripción con endpoint fuera de la lista blanca: se borra y el log no lleva el endpoint', async () => {
    const t = buildPush();
    t.db.pushSubscription.rows.push({
      id: 's1',
      tenantId: 't1',
      userId: 'u1',
      endpoint: EVIL,
      endpointHost: 'evil.example.org',
      ...keys,
    });
    const lines: string[] = [];
    const restore = spyAll(lines);
    try {
      t.sender.enqueue([
        {
          subscription: { id: 's1', tenantId: 't1', endpoint: EVIL, ...keys },
          kind: 'MECHANIC_ASSIGNMENT',
          payload: PAYLOAD,
        },
      ]);
      await t.sender.idle();
    } finally {
      restore();
    }
    expect(t.client.sendNotification).not.toHaveBeenCalled();
    expect(t.db.pushSubscription.rows).toHaveLength(0);
    const text = lines.join('\n');
    for (const secret of [
      'EVIL-TOKEN',
      EVIL,
      keys.p256dh,
      keys.auth,
      TITLE,
      BODY,
    ])
      expect(text).not.toContain(secret);
  });

  it('suscribir con un endpoint no admitido (400) no registra el endpoint', async () => {
    const { t, app, http } = await boot();
    const lines: string[] = [];
    t.db.addUser({ id: 'u1', tenantId: 't1', role: 'MECHANIC' });
    const restore = spyAll(lines);
    try {
      // Pasa el DTO (https, ≤1024) pero no la lista blanca.
      await http()
        .post('/push/subscriptions')
        .set('x-test-user', asUser('u1'))
        .send({ endpoint: EVIL, keys })
        .expect(400);
    } finally {
      restore();
      await app.close();
    }
    const text = lines.join('\n');
    for (const secret of ['EVIL-TOKEN', EVIL, keys.p256dh, keys.auth])
      expect(text).not.toContain(secret);
  });
});
