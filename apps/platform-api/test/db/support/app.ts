import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../../../src/app.module';
import { configureApp } from '../../../src/app.setup';
import { ContractAppModule } from '../../../src/contract/contract-app.module';
import { configureContractApp } from '../../../src/contract/contract.setup';
import { testSigningEnv } from '../../support/signing';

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

/** Entorno de las dos apps: BD como platform_runtime, secretos de prueba y clave de firma TEST ONLY. */
function applyTestEnv() {
  process.env.DATABASE_URL = runtimeUrl();
  process.env.TEAM_TOTP_ENCRYPTION_KEY = TEST_TOTP_KEY;
  process.env.TEAM_SESSION_SECRET = TEST_SESSION_SECRET;
  process.env.PLATFORM_PUBLIC_PORT = '3001';
  Object.assign(process.env, testSigningEnv());
}

/** App pública `/v1` (ContractAppModule + configureContractApp), como platform_runtime. */
export async function createContractApp(): Promise<INestApplication> {
  applyTestEnv();
  const moduleRef = await Test.createTestingModule({
    imports: [ContractAppModule],
  }).compile();
  const app = configureContractApp(
    moduleRef.createNestApplication({ bodyParser: false }),
  );
  await app.init();
  return app;
}

/** App Nest real del panel (AppModule completo + configureApp), conectada como platform_runtime. */
export async function createApp(): Promise<INestApplication> {
  applyTestEnv();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  return app;
}

export async function resetData(db: PrismaClient) {
  await db.$executeRawUnsafe(
    'TRUNCATE "AuditEvent", "InstanceAlert", "ManagedTenant", "Instance", "Client", "TeamSession", "TeamUser" RESTART IDENTITY CASCADE',
  );
  // `Plan` no se trunca (lo siembra la migración): se borran los creados por los tests y los
  // dos sembrados vuelven a su estado de partida (activos, sin predeterminado, sin límites).
  await db.$executeRawUnsafe(
    `DELETE FROM "Plan" WHERE "code" NOT IN ('BASE', 'COMPLETO')`,
  );
  await db.$executeRawUnsafe(
    `UPDATE "Plan" SET "active" = true, "isDefault" = false, "maxUsers" = NULL, "maxTenants" = NULL,
       "name" = CASE "code" WHEN 'BASE' THEN 'Base' ELSE 'Completo' END,
       "features" = CASE "code" WHEN 'BASE' THEN ARRAY[]::TEXT[] ELSE ARRAY['plateLookup','aiEstimation']::TEXT[] END`,
  );
}
