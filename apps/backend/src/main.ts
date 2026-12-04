import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureHttp } from './config/configure-http';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Margen para subir calendarios .ics exportados (pueden ocupar varios MB).
  app.useBodyParser('json', { limit: '15mb' });
  configureHttp(app);

  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST?.trim() || '0.0.0.0';
  await app.listen(port, host);
}

bootstrap();
