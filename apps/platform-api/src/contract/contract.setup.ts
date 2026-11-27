import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import {
  ContractExceptionFilter,
  ContractValidationException,
  validationFields,
} from './http/contract-exception.filter';

export const CONTRACT_BODY_LIMIT = '64kb';

/**
 * Configuración de la app pública `/v1` (main.ts y tests). Va aparte de `configureApp` a
 * propósito: aquí NO hay `forbidNonWhitelisted` (los campos desconocidos se ignoran, para que el
 * contrato pueda crecer de forma aditiva), el cuerpo se limita a 64 KB (solo `application/json`) y los errores son
 * uniformes. La app debe crearse con `bodyParser: false`.
 */
export function configureContractApp(app: INestApplication) {
  const http = app.getHttpAdapter().getInstance();
  http.set('trust proxy', 1);
  http.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Solo JSON: cualquier otro tipo con cuerpo (urlencoded, texto, multipart...) da 415 uniforme.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const empty =
      req.headers['content-length'] === '0' &&
      !req.headers['transfer-encoding'];
    if (!empty && req.is('application/json') === false) {
      res.status(415).json({
        statusCode: 415,
        error: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'El tipo de contenido debe ser application/json.',
      });
      return;
    }
    next();
  });
  (app as NestExpressApplication).useBodyParser('json', {
    limit: CONTRACT_BODY_LIMIT,
    type: 'application/json',
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidUnknownValues: true,
      exceptionFactory: (errors) =>
        new ContractValidationException(validationFields(errors)),
    }),
  );
  app.useGlobalFilters(new ContractExceptionFilter());
  return app;
}
