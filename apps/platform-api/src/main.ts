import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { configureApp } from './app.setup';
import { AppModule } from './app.module';
import { ContractAppModule } from './contract/contract-app.module';
import { configureContractApp } from './contract/contract.setup';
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
  // Dos apps Nest en un proceso: el panel (PORT) y la API pública de instancias /v1
  // (PLATFORM_PUBLIC_PORT). Cada una con su módulo raíz, sus guards y sus pipes: ninguna ruta del
  // panel se monta en el listener público ni /v1 en el del panel.
  const panel = await NestFactory.create(AppModule);
  configureApp(panel);
  panel.enableShutdownHooks();

  // bodyParser: false: configureContractApp registra solo JSON (64 KB).
  const contract = await NestFactory.create(ContractAppModule, {
    bodyParser: false,
  });
  configureContractApp(contract);
  contract.enableShutdownHooks();

  await panel.listen(env.port, env.host);
  await contract.listen(env.publicPort, env.host);
}

bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
