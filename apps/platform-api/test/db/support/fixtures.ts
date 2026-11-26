import { INestApplication } from '@nestjs/common';
import { PrismaClient, TeamRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { clock } from './clock';
import { call, sessionCookie } from './http';
import { codeForStep } from './totp';

export const PASSWORD = 'correct horse battery staple';
export const NEW_PASSWORD = 'another long passphrase 42';

// Coste 4 para que los tests sean rápidos (bcrypt.compare acepta cualquier coste).
const FAST_HASH = bcrypt.hashSync(PASSWORD, 4);

let seq = 0;
export function uniqueEmail(prefix = 'user') {
  seq += 1;
  return `${prefix}${seq}-${Date.now() % 100000}@example.com`;
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  role: TeamRole;
  /** `nombre=valor` de la cookie de sesión COMPLETA. */
  cookie: string;
  secret: string;
  recoveryCodes: string[];
  /** Último paso TOTP consumido por este usuario. */
  lastStep: number;
}

export async function createUser(
  db: PrismaClient,
  opts: {
    email?: string;
    role?: TeamRole;
    password?: string;
    passwordHash?: string;
    active?: boolean;
    mustChangePassword?: boolean;
  } = {},
) {
  return db.teamUser.create({
    data: {
      email: opts.email ?? uniqueEmail(),
      name: 'Test User',
      role: opts.role ?? 'OWNER',
      passwordHash:
        opts.passwordHash ??
        (opts.password ? bcrypt.hashSync(opts.password, 4) : FAST_HASH),
      active: opts.active ?? true,
      mustChangePassword: opts.mustChangePassword ?? false,
    },
  });
}

export async function loginPartial(
  app: INestApplication,
  email: string,
  password = PASSWORD,
) {
  const res = await call(app, 'post', '/auth/login', {
    body: { email, password },
  }).expect(200);
  return { res, cookie: sessionCookie(res) };
}

/** Alta del TOTP con una sesión parcial. Devuelve la sesión completa. */
export async function enrollTotp(app: INestApplication, partialCookie: string) {
  const setup = await call(app, 'post', '/auth/2fa/setup', {
    cookie: partialCookie,
  }).expect(200);
  const secret: string = setup.body.secret;
  const step = clock.step();
  const enable = await call(app, 'post', '/auth/2fa/enable', {
    cookie: partialCookie,
    body: { code: codeForStep(secret, step) },
  }).expect(200);
  return {
    cookie: sessionCookie(enable),
    secret,
    step,
    recoveryCodes: enable.body.recoveryCodes as string[],
  };
}

/** Crea un usuario, entra y da de alta su TOTP: queda con sesión completa. */
export async function signIn(
  app: INestApplication,
  db: PrismaClient,
  opts: { role?: TeamRole; email?: string } = {},
): Promise<TestUser> {
  const row = await createUser(db, opts);
  const { cookie } = await loginPartial(app, row.email);
  const enrolled = await enrollTotp(app, cookie);
  return {
    id: row.id,
    email: row.email,
    password: PASSWORD,
    role: row.role,
    cookie: enrolled.cookie,
    secret: enrolled.secret,
    recoveryCodes: enrolled.recoveryCodes,
    lastStep: enrolled.step,
  };
}

/** Código TOTP válido y no usado todavía: adelanta el reloj al siguiente paso si hace falta. */
export function freshCode(user: TestUser) {
  if (clock.step() <= user.lastStep) clock.toStep(user.lastStep + 1);
  const step = clock.step();
  user.lastStep = step;
  return codeForStep(user.secret, step);
}

/** Nueva sesión completa (login + TOTP) de un usuario ya dado de alta. */
export async function loginFull(app: INestApplication, user: TestUser) {
  const { cookie: partial } = await loginPartial(
    app,
    user.email,
    user.password,
  );
  const res = await call(app, 'post', '/auth/totp', {
    cookie: partial,
    body: { code: freshCode(user) },
  }).expect(200);
  return sessionCookie(res);
}

/** Re-autentica la sesión con un TOTP nuevo (ventana de 5 min). */
export async function reauth(
  app: INestApplication,
  user: TestUser,
  cookie = user.cookie,
) {
  await call(app, 'post', '/auth/reauth', {
    cookie,
    body: { code: freshCode(user) },
  }).expect(200);
}

export const OWNER_ONLY_UUID = '00000000-0000-4000-8000-000000000001';
