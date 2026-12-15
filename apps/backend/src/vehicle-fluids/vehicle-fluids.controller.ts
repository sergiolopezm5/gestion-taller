import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { Response } from 'express';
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
  FluidImageParamsDto,
  FluidsPlateQueryDto,
  IadaMakesQueryDto,
  IadaModelsQueryDto,
  IadaSelectDto,
  IadaTypesQueryDto,
  LookupFluidsDto,
  SelectFluidsDto,
} from './dto/fluids.dto';
import { FluidImageService } from './fluid-image.service';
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
    private readonly images: FluidImageService,
  ) {}

  @Get()
  @Roles(...READ_ROLES)
  list(
    @TenantId() tenantId: string,
    @Query(createValidationPipe()) query: FluidsPlateQueryDto,
  ) {
    return this.service.list(tenantId, query.plate);
  }

  /**
   * Imagen WebP del bote de un aceite de motor guardado en el perfil `(taller, matrícula, fuente)`.
   * 404 `FLUIDS_IMAGE_NOT_FOUND` para cualquier motivo; 429 si el taller agota sus descargas.
   */
  @Get('images/:source/:productId')
  @Roles(...READ_ROLES)
  async image(
    @TenantId() tenantId: string,
    @Param(createValidationPipe()) params: FluidImageParamsDto,
    @Query(createValidationPipe()) query: FluidsPlateQueryDto,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const image = await this.images.getImage(
      tenantId,
      query.plate,
      params.source,
      params.productId,
      ifNoneMatch,
    );
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'private, max-age=86400',
      ETag: image.etag,
    });
    if (!image.data) {
      res.status(304).end();
      return;
    }
    res.set('Content-Type', 'image/webp');
    res.status(200).send(image.data);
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
