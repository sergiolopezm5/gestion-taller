import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { PrismaModule } from '../prisma/prisma.module';
import { TimeEntriesModule } from '../time-entries/time-entries.module';
import { WorkOrderPartsModule } from '../work-order-parts/work-order-parts.module';
import { WorkOrderServicesModule } from '../work-order-services/work-order-services.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantCleanupService } from './assistant-cleanup.service';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantLookupService } from './assistant-lookup.service';
import { AssistantInterpreterService } from './assistant-interpreter.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantResolverService } from './assistant-resolver.service';
import { AssistantSettingsService } from './assistant-settings.service';
import { AssistantTranscriberService } from './assistant-transcriber.service';
import { AssistantController } from './assistant.controller';

@Module({
  imports: [
    PrismaModule,
    AiModule,
    TimeEntriesModule,
    WorkOrdersModule,
    WorkOrderServicesModule,
    WorkOrderPartsModule,
  ],
  controllers: [AssistantController],
  providers: [
    AssistantApplierRegistry,
    AssistantResolverService,
    AssistantInterpreterService,
    AssistantSettingsService,
    AssistantDraftsService,
    AssistantRateLimiterService,
    AssistantTranscriberService,
    AssistantCleanupService,
    AssistantLookupService,
    CredentialCryptoService,
  ],
})
export class AssistantModule {}
