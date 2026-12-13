import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CalendarImportService } from './calendar-import.service';
import { CalendarIntegrationsController } from './calendar-integrations.controller';
import { CalendarIntegrationsService } from './calendar-integrations.service';
import { CredentialCryptoService } from './lib/credential-crypto.service';
import { IcloudCaldavClient } from './lib/icloud-caldav.client';

@Module({
  imports: [PrismaModule, AppointmentsModule],
  controllers: [CalendarIntegrationsController],
  providers: [
    CalendarIntegrationsService,
    CalendarImportService,
    CredentialCryptoService,
    IcloudCaldavClient,
  ],
})
export class CalendarIntegrationsModule {}
