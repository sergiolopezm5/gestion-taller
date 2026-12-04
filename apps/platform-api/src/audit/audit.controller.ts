import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../common/decorators';
import { AuditService } from './audit.service';
import { ListAuditDto } from './dto/list-audit.dto';

@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Roles('OWNER', 'SUPPORT')
  list(@Query() query: ListAuditDto) {
    return this.audit.list(query);
  }
}
