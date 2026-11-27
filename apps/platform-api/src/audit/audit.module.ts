import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller';
import { AuditCoreModule } from './audit-core.module';

/** Panel: añade `GET /audit` al servicio de AuditCoreModule. */
@Module({ imports: [AuditCoreModule], controllers: [AuditController] })
export class AuditModule {}
