import { Module } from '@nestjs/common';
import { CredentialCryptoService } from '../calendar-integrations/lib/credential-crypto.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AiSettingsService } from './ai-settings.service';

@Module({
  imports: [PrismaModule],
  providers: [AiSettingsService, CredentialCryptoService],
  exports: [AiSettingsService, CredentialCryptoService],
})
export class AiModule {}
