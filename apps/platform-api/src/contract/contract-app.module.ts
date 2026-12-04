import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuditCoreModule } from '../audit/audit-core.module';
import { EnvModule } from '../config/env.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ContractModule } from './contract.module';
import { ContractRateLimitGuard } from './guards/contract-rate-limit.guard';
import { InstanceAuthGuard } from './guards/instance-auth.guard';

/**
 * Módulo raíz de la app pública (`/v1`). No importa ningún módulo del panel: ni sesiones, ni CSRF,
 * ni AuditController. Los guards globales: límite por IP y autenticación de instancia (deniega
 * por defecto).
 */
@Module({
  imports: [EnvModule, PrismaModule, AuditCoreModule, ContractModule],
  providers: [
    { provide: APP_GUARD, useClass: ContractRateLimitGuard },
    { provide: APP_GUARD, useClass: InstanceAuthGuard },
  ],
})
export class ContractAppModule {}
