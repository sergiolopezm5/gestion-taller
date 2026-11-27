import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';

/** Solo el servicio (sin controller): lo comparten el panel y la app de contrato `/v1`. */
@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditCoreModule {}
