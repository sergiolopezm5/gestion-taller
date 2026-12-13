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
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { VehiclesService } from './vehicles.service';

@Controller('vehicles')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class VehiclesController {
  constructor(private readonly vehiclesService: VehiclesService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(
    @TenantId() tenantId: string,
    @Query('customerId') customerId?: string,
    @Query('search') search?: string,
  ) {
    return this.vehiclesService.list(tenantId, customerId, search);
  }

  @Get('plate-lookup')
  @Roles('ADMIN', 'MECHANIC')
  lookupPlate(@TenantId() tenantId: string, @Query('plate') plate: string) {
    if (!plate || plate.length < 4) return null;
    return this.vehiclesService.lookupPlate(
      tenantId,
      plate.toUpperCase().trim(),
    );
  }

  @Get(':id')
  @Roles('ADMIN', 'MECHANIC')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.vehiclesService.findOne(tenantId, id);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @TenantId() tenantId: string,
    @Body(createValidationPipe())
    dto: CreateVehicleDto,
  ) {
    return this.vehiclesService.create(tenantId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(createValidationPipe())
    dto: UpdateVehicleDto,
  ) {
    return this.vehiclesService.update(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.vehiclesService.remove(tenantId, id);
  }
}
