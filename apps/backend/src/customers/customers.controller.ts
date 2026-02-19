import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { CustomersService } from './customers.service';

@Controller('customers')
@UseGuards(JwtAuthGuard, TenantGuard)
export class CustomersController {
  constructor(private customers: CustomersService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.customers.list(tenantId);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body() body: { name: string; phone?: string; email?: string },
  ) {
    return this.customers.create(tenantId, body);
  }
}
