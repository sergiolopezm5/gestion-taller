import { Module } from '@nestjs/common';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AiSettingsService } from './ai-settings.service';
import { EstimationsController } from './estimations.controller';
import { EstimationsService } from './estimations.service';

@Module({
  imports: [PrismaModule],
  controllers: [EstimationsController],
  providers: [EstimationsService, AiSettingsService, CredentialCryptoService],
  exports: [EstimationsService],
})
export class EstimationsModule {}
