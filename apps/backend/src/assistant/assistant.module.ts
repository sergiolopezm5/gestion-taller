import { Module } from '@nestjs/common';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { PrismaModule } from '../prisma/prisma.module';
import { TimeEntriesModule } from '../time-entries/time-entries.module';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantCleanupService } from './assistant-cleanup.service';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantRateLimitInterceptor } from './assistant-rate-limit.interceptor';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantResolverService } from './assistant-resolver.service';
import { AssistantSettingsService } from './assistant-settings.service';
import { AssistantController } from './assistant.controller';

@Module({
  imports: [PrismaModule, TimeEntriesModule],
  controllers: [AssistantController],
  providers: [
    AssistantApplierRegistry,
    AssistantResolverService,
    AssistantSettingsService,
    AssistantDraftsService,
    AssistantRateLimiterService,
    AssistantRateLimitInterceptor,
    AssistantCleanupService,
    CredentialCryptoService,
  ],
})
export class AssistantModule {}
