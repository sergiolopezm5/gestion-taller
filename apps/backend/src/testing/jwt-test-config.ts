import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * `ConfigService` para tests HTTP con la `JwtStrategy` real.
 *
 * No usar `ConfigModule.forRoot({ load: [() => ({ JWT_SECRET })] })`: al
 * importar `@prisma/client` se carga `apps/backend/.env` en `process.env`, y
 * `ConfigService.get` antepone `process.env` a lo de `load`. La estrategia
 * validaba entonces con el secreto del `.env` y el test firmaba con otro:
 * todo 401 en local y verde en una máquina sin `.env` (T-0041).
 */
export function jwtTestConfigProvider(
  secret: string,
  extra: Record<string, unknown> = {},
): Provider {
  const values: Record<string, unknown> = { ...extra, JWT_SECRET: secret };
  return {
    provide: ConfigService,
    useValue: {
      get: (key: string, fallback?: unknown) =>
        key in values ? values[key] : fallback,
    },
  };
}

/**
 * Pone en `process.env.JWT_SECRET` un secreto que no es el del test, como el
 * `.env` de un desarrollador. Devuelve la función que lo restaura. Sirve para
 * que el test falle si alguien vuelve a leer el secreto del entorno.
 */
export function withForeignEnvJwtSecret(): () => void {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'secreto-del-entorno-que-el-test-no-debe-usar';
  return () => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  };
}
