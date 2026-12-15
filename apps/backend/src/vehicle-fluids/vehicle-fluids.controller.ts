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
  IadaMakesQueryDto,
  IadaModelsQueryDto,
  IadaSelectDto,
  IadaTypesQueryDto,
  LookupFluidsDto,
  SelectFluidsDto,
} from './dto/fluids.dto';
import { FluidsErrorsFilter } from './fluids-rate-limit.exception';
import { IadaService } from './iada.service';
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
  constructor(
    private readonly service: VehicleFluidsService,
    private readonly iada: IadaService,
  ) {}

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

  @Get('iada/makes')
  @Roles(...CONSULT_ROLES)
  iadaMakes(
    @TenantId() tenantId: string,
    @Query(createValidationPipe()) query: IadaMakesQueryDto,
  ) {
    return this.iada.listMakes(tenantId, query.category ?? 'CARS');
  }

  @Get('iada/models')
  @Roles(...CONSULT_ROLES)
  iadaModels(
    @TenantId() tenantId: string,
    @Query(createValidationPipe()) query: IadaModelsQueryDto,
  ) {
    return this.iada.listModels(tenantId, query.makeId);
  }

  @Get('iada/types')
  @Roles(...CONSULT_ROLES)
  iadaTypes(
    @TenantId() tenantId: string,
    @Query(createValidationPipe()) query: IadaTypesQueryDto,
  ) {
    return this.iada.listTypes(tenantId, query.modelId);
  }

  @Post('iada/select')
  @Roles(...CONSULT_ROLES)
  iadaSelect(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(createValidationPipe()) dto: IadaSelectDto,
  ) {
    return this.iada.selectType(
      tenantId,
      { userId: user.userId },
      dto.plate,
      dto.typeId,
    );
  }
}
