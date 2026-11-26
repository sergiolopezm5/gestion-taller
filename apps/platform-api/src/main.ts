import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { configureApp } from './app.setup';
import { AppModule } from './app.module';
import { EnvError, loadEnv } from './config/env';

async function bootstrap() {
  let env: ReturnType<typeof loadEnv>;
  try {
    env = loadEnv();
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`Configuración no válida: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(env.port, env.host);
}

bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
