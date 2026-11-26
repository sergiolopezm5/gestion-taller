import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { ClientsModule } from './clients/clients.module';
import { CsrfGuard } from './common/guards/csrf.guard';
import { ReauthGuard } from './common/guards/reauth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { SessionGuard } from './common/guards/session.guard';
import { EnvModule } from './config/env.module';
import { HealthController } from './health/health.controller';
import { InstancesModule } from './instances/instances.module';
import { ManagedTenantsModule } from './managed-tenants/managed-tenants.module';
import { OverviewModule } from './overview/overview.module';
import { PrismaModule } from './prisma/prisma.module';
import { SessionsModule } from './sessions/sessions.module';
import { TeamModule } from './team/team.module';

@Module({
  imports: [
    EnvModule,
    PrismaModule,
    SessionsModule,
    AuditModule,
    AuthModule,
    TeamModule,
    ClientsModule,
    InstancesModule,
    ManagedTenantsModule,
    OverviewModule,
  ],
  controllers: [HealthController],
  providers: [
    // El orden importa: CSRF, sesión (deniega por defecto), roles, reauth.
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: ReauthGuard },
  ],
})
export class AppModule {}
