import { Module } from '@nestjs/common';
import { ContractController } from './contract.controller';
import { ContractRateLimiter } from './guards/contract-rate-limit.guard';
import { HeartbeatService } from './heartbeat.service';
import { RegisterService } from './register.service';
import { RotateKeyService } from './rotate-key.service';
import { loadSigning } from '../config/env';
import { SIGNING_MATERIAL, SigningService } from './signing/signing.service';

@Module({
  controllers: [ContractController],
  providers: [
    RegisterService,
    HeartbeatService,
    RotateKeyService,
    { provide: SIGNING_MATERIAL, useFactory: () => loadSigning() },
    SigningService,
    ContractRateLimiter,
  ],
  exports: [ContractRateLimiter],
})
export class ContractModule {}
