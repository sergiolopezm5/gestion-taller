import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { SuppliersService } from './suppliers.service';

@Controller('suppliers')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(@TenantId() tenantId: string, @Query('active') active?: string) {
    return this.suppliersService.list(tenantId, active);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateSupplierDto,
  ) {
    return this.suppliersService.create(tenantId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateSupplierDto,
  ) {
    return this.suppliersService.update(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.suppliersService.softDelete(tenantId, id);
  }
}
