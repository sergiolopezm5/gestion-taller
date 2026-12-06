import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import * as webpush from 'web-push';
import { PushCleanupService } from './push-cleanup.service';
import { PushConfig } from './push-config';
import { PushFlushInterceptor } from './push-flush.interceptor';
import { PushPreferencesService } from './push-preferences.service';
import { PushRateLimiter } from './push-rate-limiter.service';
import { PushSenderService } from './push-sender.service';
import { PushSubscriptionsService } from './push-subscriptions.service';
import { PushController } from './push.controller';
import { WEB_PUSH_CLIENT } from './push.constants';
import { PushService } from './push.service';
import { PushStatusAlertService } from './push-status-alert.service';

/** Global para que los servicios de negocio inyecten `PushService` sin importar el módulo. */
@Global()
@Module({
  controllers: [PushController],
  providers: [
    PushConfig,
    // `web-push` sin `proxy`, sin redirecciones y con TLS verificado (SEC-38).
    { provide: WEB_PUSH_CLIENT, useValue: webpush },
    PushRateLimiter,
    PushSenderService,
    PushService,
    PushSubscriptionsService,
    PushPreferencesService,
    PushCleanupService,
    PushStatusAlertService,
    { provide: APP_INTERCEPTOR, useClass: PushFlushInterceptor },
  ],
  exports: [PushService, PushConfig],
})
export class PushModule {}
