import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  CurrentUser,
  CurrentUserDecorator,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import {
  FluidsPlateQueryDto,
  LookupFluidsDto,
  SelectFluidsDto,
} from './dto/fluids.dto';
import { FluidsErrorsFilter } from './fluids-rate-limit.exception';
import { VehicleFluidsService } from './vehicle-fluids.service';

const READ_ROLES: Role[] = [
  'ADMIN',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'MECHANIC',
];
const CONSULT_ROLES: Role[] = ['ADMIN', 'RECEPTIONIST', 'MECHANIC'];

@Controller('vehicle-fluids')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@UseFilters(FluidsErrorsFilter)
export class VehicleFluidsController {
  constructor(private readonly service: VehicleFluidsService) {}

  @Get()
  @Roles(...READ_ROLES)
  list(
    @TenantId() tenantId: string,
    @Query(createValidationPipe()) query: FluidsPlateQueryDto,
  ) {
    return this.service.list(tenantId, query.plate);
  }

  @Post('lookup')
  @Roles(...CONSULT_ROLES)
  lookup(
    @TenantId() tenantId: string,
    @Body(createValidationPipe()) dto: LookupFluidsDto,
  ) {
    return this.service.lookup(tenantId, dto.plate, dto.source);
  }

  @Post('select')
  @Roles(...CONSULT_ROLES)
  select(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(createValidationPipe()) dto: SelectFluidsDto,
  ) {
    return this.service.select(
      tenantId,
      { userId: user.userId },
      dto.plate,
      dto.source,
      dto.sourceVehicleId,
    );
  }
}
