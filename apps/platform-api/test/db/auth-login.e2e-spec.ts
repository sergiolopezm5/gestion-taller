import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createApp, ownerDb, resetData } from './support/app';
import { clock } from './support/clock';
import {
  createUser,
  loginPartial,
  PASSWORD,
  signIn,
  uniqueEmail,
} from './support/fixtures';
import { call, SESSION_COOKIE, setCookies } from './support/http';

describe('login (Postgres real)', () => {
  let app: INestApplication;
  let db: PrismaClient;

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
  beforeEach(() => resetData(db));

  it('contraseña correcta sin TOTP dado de alta: 200 con next "setup" y cookie de sesión', async () => {
    const user = await createUser(db);
    const res = await call(app, 'post', '/auth/login', {
      body: { email: user.email, password: PASSWORD },
    }).expect(200);
    expect(res.body).toEqual({ next: 'setup', mustChangePassword: false });
    expect(setCookies(res).join(';')).toContain(`${SESSION_COOKIE}=`);
  });

  it('con TOTP activo responde next "totp"; el email no distingue mayúsculas ni espacios', async () => {
    const user = await signIn(app, db);
    const res = await call(app, 'post', '/auth/login', {
      body: { email: `  ${user.email.toUpperCase()} `, password: PASSWORD },
    }).expect(200);
    expect(res.body.next).toBe('totp');
  });

  it('la cookie lleva __Host-, HttpOnly, Secure, SameSite=Strict, Path=/ y sin Domain', async () => {
    const user = await createUser(db);
    const res = await call(app, 'post', '/auth/login', {
      body: { email: user.email, password: PASSWORD },
    }).expect(200);
    const cookies = setCookies(res);
    expect(cookies).toHaveLength(1);
    const [cookie] = cookies;
    expect(cookie.startsWith('__Host-')).toBe(true);
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/;\s*SameSite=Strict/i);
    expect(cookie).toMatch(/;\s*Path=\/(;|$)/i);
    expect(cookie).not.toMatch(/Domain=/i);
    // El token nunca va en el cuerpo ni se guarda en claro en la BD.
    const token = cookie.split(';')[0].split('=')[1];
    expect(JSON.stringify(res.body)).not.toContain(token);
    const rows = await db.teamSession.findMany();
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(rows[0].tokenHmac).toMatch(/^[0-9a-f]{64}$/);
  });

  it('la sesión de cookie completa dura 8 h y la parcial 5 min', async () => {
    const user = await signIn(app, db);
    const full = await db.teamSession.findFirst({
      where: { userId: user.id, stage: 'FULL' },
    });
    const hours = (full.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(7.9);
    expect(hours).toBeLessThanOrEqual(8);
    await loginPartial(app, user.email);
    const partial = await db.teamSession.findFirst({
      where: { userId: user.id, stage: 'PARTIAL', revokedAt: null },
    });
    const minutes = (partial.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(4.9);
    expect(minutes).toBeLessThanOrEqual(5);
  });

  it('contraseña incorrecta: 401 sin cookie ni sesión creada', async () => {
    const user = await createUser(db);
    const res = await call(app, 'post', '/auth/login', {
      body: { email: user.email, password: 'no-es-esta-clave' },
    }).expect(401);
    expect(setCookies(res)).toHaveLength(0);
    expect(await db.teamSession.count()).toBe(0);
  });

  it('email inexistente, contraseña errónea y usuario desactivado dan EXACTAMENTE la misma respuesta', async () => {
    const real = await createUser(db);
    const inactive = await createUser(db, { active: false });
    const wrongPassword = await call(app, 'post', '/auth/login', {
      body: { email: real.email, password: 'mala-contraseña' },
    });
    const unknownEmail = await call(app, 'post', '/auth/login', {
      body: { email: uniqueEmail('nadie'), password: 'mala-contraseña' },
    });
    const inactiveRight = await call(app, 'post', '/auth/login', {
      body: { email: inactive.email, password: PASSWORD },
    });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(wrongPassword.status);
    expect(inactiveRight.status).toBe(wrongPassword.status);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(inactiveRight.body).toEqual(wrongPassword.body);
    expect(setCookies(inactiveRight)).toHaveLength(0);
  });

  it('el tiempo de respuesta es homogéneo: email inexistente y contraseña errónea tardan lo mismo (comparación holgada)', async () => {
    // Con coste 12 (el de producción) ambos caminos hacen una comparación bcrypt completa.
    const hash12 = bcrypt.hashSync(PASSWORD, 12);
    const real = await createUser(db, { passwordHash: hash12 });
    const measure = async (email: string) => {
      const t0 = process.hrtime.bigint();
      await call(app, 'post', '/auth/login', {
        body: { email, password: 'mala-contraseña' },
      });
      return Number(process.hrtime.bigint() - t0) / 1e6;
    };
    // Un par de intentos por camino (el límite por email es 10 / 15 min), alternados.
    const known: number[] = [];
    const unknown: number[] = [];
    for (let i = 0; i < 3; i++) {
      known.push(await measure(real.email));
      unknown.push(await measure(uniqueEmail('nadie')));
    }
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[1];
    const [k, u] = [median(known), median(unknown)];
    // Ambos pagan un bcrypt de coste 12 (> decenas de ms) y ninguno es mucho más rápido.
    expect(Math.min(k, u)).toBeGreaterThan(30);
    expect(Math.max(k, u) / Math.min(k, u)).toBeLessThan(3);
  });

  it.each([
    ['cuerpo vacío', {}],
    ['email no válido', { email: 'no-es-email', password: 'x' }],
    ['sin contraseña', { email: 'a@b.co' }],
    [
      'contraseña de más de 72 caracteres',
      { email: 'a@b.co', password: 'x'.repeat(73) },
    ],
    [
      'contraseña de más de 72 bytes (37 "ñ" = 74 bytes)',
      { email: 'a@b.co', password: 'ñ'.repeat(37) },
    ],
    ['campo no permitido', { email: 'a@b.co', password: 'x', role: 'OWNER' }],
    [
      'email como objeto (inyección)',
      { email: { contains: '' }, password: 'x' },
    ],
  ])('body inválido (%s): 400', async (_name, body) => {
    await call(app, 'post', '/auth/login', { body }).expect(400);
  });

  it('CSRF: un POST sin X-Platform-Request es 403 aunque las credenciales sean correctas, y no crea sesión', async () => {
    const user = await createUser(db);
    await call(app, 'post', '/auth/login', {
      body: { email: user.email, password: PASSWORD },
      csrf: false,
    }).expect(403);
    expect(await db.teamSession.count()).toBe(0);
  });

  it('CSRF: GET no necesita la cabecera', async () => {
    await call(app, 'get', '/health').expect(200);
  });

  it('las respuestas llevan Cache-Control: no-store y no exponen X-Powered-By', async () => {
    const res = await call(app, 'get', '/health').expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
