import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Req,
} from '@nestjs/common';
import { AuthContext, PlatformRequest } from '../common/auth-context';
import { Auth, RequireReauth, Roles } from '../common/decorators';
import { requestMeta } from '../common/http/request-meta';
import { PutLicenseDto } from './dto/license.dto';
import { LicensesService } from './licenses.service';

/** Licencia de una instancia dedicada. */
@Controller('instances/:id/license')
@Roles('OWNER', 'SUPPORT')
export class InstanceLicenseController {
  constructor(private readonly licenses: LicensesService) {}

  @Get()
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.licenses.getForInstance(id);
  }

  @Put()
  @Roles('OWNER')
  @RequireReauth()
  put(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PutLicenseDto,
    @Req() req: PlatformRequest,
  ) {
    return this.licenses.putForInstance(auth, id, dto, requestMeta(req));
  }
}

/** Licencia de un taller de la SaaS. */
@Controller('instances/:instanceId/tenants/:id/license')
@Roles('OWNER', 'SUPPORT')
export class TenantLicenseController {
  constructor(private readonly licenses: LicensesService) {}

  @Get()
  get(
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.licenses.getForTenant(instanceId, id);
  }

  @Put()
  @Roles('OWNER')
  @RequireReauth()
  put(
    @Auth() auth: AuthContext,
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PutLicenseDto,
    @Req() req: PlatformRequest,
  ) {
    return this.licenses.putForTenant(
      auth,
      instanceId,
      id,
      dto,
      requestMeta(req),
    );
  }
}
