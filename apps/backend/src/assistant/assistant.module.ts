import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AppointmentsModule } from '../appointments/appointments.module';
import { CapacityModule } from '../capacity/capacity.module';
import { EstimationsModule } from '../estimations/estimations.module';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { PrismaModule } from '../prisma/prisma.module';
import { TimeEntriesModule } from '../time-entries/time-entries.module';
import { WorkSlotsModule } from '../work-slots/work-slots.module';
import { WorkOrderPartsModule } from '../work-order-parts/work-order-parts.module';
import { WorkOrderServicesModule } from '../work-order-services/work-order-services.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { AssistantAppointmentApplier } from './assistant-appointment.applier';
import { AssistantExistingAppointmentApplier } from './assistant-existing-appointment.applier';
import { AssistantAppointmentResolver } from './assistant-appointment.resolver';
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
    AppointmentsModule,
    CapacityModule,
    EstimationsModule,
    WorkSlotsModule,
    TimeEntriesModule,
    WorkOrdersModule,
    WorkOrderServicesModule,
    WorkOrderPartsModule,
  ],
  controllers: [AssistantController],
  providers: [
    AssistantApplierRegistry,
    AssistantResolverService,
    AssistantAppointmentResolver,
    AssistantAppointmentApplier,
    AssistantExistingAppointmentApplier,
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
