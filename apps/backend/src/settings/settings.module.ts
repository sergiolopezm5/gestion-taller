import { Module } from '@nestjs/common';
import { BrandingService } from './branding.service';
import {
  LogoUploadRateLimiter,
  PublicPwaRateLimiter,
} from './lib/rate-limiters';
import { PublicPwaController } from './public-pwa.controller';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  controllers: [SettingsController, PublicPwaController],
  providers: [
    SettingsService,
    BrandingService,
    LogoUploadRateLimiter,
    PublicPwaRateLimiter,
  ],
})
export class SettingsModule {}
