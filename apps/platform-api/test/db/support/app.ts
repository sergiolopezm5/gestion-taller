import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../../../src/app.module';
import { configureApp } from '../../../src/app.setup';

export const TEST_TOTP_KEY = Buffer.alloc(32, 9).toString('base64');
export const TEST_SESSION_SECRET = 'test-session-secret-'.padEnd(48, 'x');

export function ownerUrl() {
  const url = process.env.TEST_OWNER_DATABASE_URL;
  if (!url) throw new Error('Falta TEST_OWNER_DATABASE_URL (globalSetup).');
  return url;
}

export function runtimeUrl() {
  const url = process.env.TEST_RUNTIME_DATABASE_URL;
  if (!url) throw new Error('Falta TEST_RUNTIME_DATABASE_URL (globalSetup).');
  return url;
}

/** Cliente con el rol dueño de las tablas: solo para preparar datos e inspeccionar. */
export function ownerDb() {
  return new PrismaClient({ datasources: { db: { url: ownerUrl() } } });
}

/** Cliente con el rol platform_runtime, el mismo que usa la API en producción. */
export function runtimeDb() {
  return new PrismaClient({ datasources: { db: { url: runtimeUrl() } } });
}

/** App Nest real (AppModule completo + configureApp), conectada como platform_runtime. */
export async function createApp(): Promise<INestApplication> {
  process.env.DATABASE_URL = runtimeUrl();
  process.env.TEAM_TOTP_ENCRYPTION_KEY = TEST_TOTP_KEY;
  process.env.TEAM_SESSION_SECRET = TEST_SESSION_SECRET;
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  return app;
}

export async function resetData(db: PrismaClient) {
  await db.$executeRawUnsafe(
    'TRUNCATE "AuditEvent", "ManagedTenant", "Instance", "Client", "TeamSession", "TeamUser" RESTART IDENTITY CASCADE',
  );
}
