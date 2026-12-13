import { Logger, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { TenantsModule } from '../tenants/tenants.module';
import { JwtStrategy } from './jwt.strategy';
import { AuthSessionsService } from './auth-sessions.service';
import { LoginThrottleService } from './login-throttle.service';
import { LoginIpLimiter } from './login-ip-limiter';
import { AuthSessionsCleanupService } from './auth-sessions-cleanup.service';
import {
  SessionRateLimiter,
  SessionRequestGuard,
} from './session-request.guard';
import {
  SESSION_CONFIG,
  loadSessionConfig,
  logSessionConfig,
} from './session-config';

@Module({
  imports: [
    UsersModule,
    TenantsModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get('JWT_EXPIRES_IN') ?? '15m',
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    AuthSessionsService,
    AuthSessionsCleanupService,
    LoginThrottleService,
    LoginIpLimiter,
    SessionRateLimiter,
    SessionRequestGuard,
    {
      // Valida las duraciones y la cookie al arrancar: un valor mal escrito impide levantar la app.
      provide: SESSION_CONFIG,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const config = loadSessionConfig((key) =>
          configService.get<string>(key),
        );
        logSessionConfig(config, new Logger('Auth'));
        return config;
      },
    },
  ],
})
export class AuthModule {}
