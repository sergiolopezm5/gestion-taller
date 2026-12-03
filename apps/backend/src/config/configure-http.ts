import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import {
  createCorsPolicy,
  parseAllowedOrigins,
  parseBooleanFlag,
} from './cors';
import { parseTrustProxy } from './trust-proxy';

/** Configuración HTTP de la app: trust proxy, cabeceras y CORS estricto. */
export function configureHttp(
  app: NestExpressApplication,
  env: NodeJS.ProcessEnv = process.env,
) {
  const trustProxy = parseTrustProxy(env.TRUST_PROXY);
  const allowedOrigins = parseAllowedOrigins(env.CORS_ALLOWED_ORIGINS);
  const allowPrivateNetworks = parseBooleanFlag(
    env.CORS_ALLOW_PRIVATE_NETWORKS,
    true,
  );
  const policy = createCorsPolicy({ allowedOrigins, allowPrivateNetworks });

  app.set('trust proxy', trustProxy);
  app.disable('x-powered-by');

  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin !== undefined && !policy.isAllowed(origin)) {
      res.status(403).json({ statusCode: 403, message: 'Origin not allowed' });
      return;
    }
    next();
  });

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => callback(null, policy.isAllowed(origin)),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  new Logger('Http').log(
    `CORS: ${allowedOrigins.length} origen(es) configurado(s), redes privadas ${
      allowPrivateNetworks ? 'sí' : 'no'
    }; trust proxy: ${trustProxy}`,
  );
}
