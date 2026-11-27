import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { AuthContext, PlatformRequest } from '../common/auth-context';
import { Auth, RequireReauth, Roles } from '../common/decorators';
import { ReasonDto } from '../common/dto/transition.dto';
import { requestMeta } from '../common/http/request-meta';
import {
  AssignTenantDto,
  CreateTenantDto,
  ListTenantsDto,
  UpdateTenantDto,
} from './dto/tenant.dto';
import { ManagedTenantsService } from './managed-tenants.service';

@Controller('instances/:instanceId/tenants')
@Roles('OWNER', 'SUPPORT')
export class ManagedTenantsController {
  constructor(private readonly tenants: ManagedTenantsService) {}

  @Get()
  list(
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Query() query: ListTenantsDto,
  ) {
    return this.tenants.list(instanceId, query);
  }

  @Get(':id')
  get(
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tenants.get(instanceId, id);
  }

  @Post()
  create(
    @Auth() auth: AuthContext,
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Body() dto: CreateTenantDto,
    @Req() req: PlatformRequest,
  ) {
    return this.tenants.create(auth, instanceId, dto, requestMeta(req));
  }

  @Patch(':id')
  update(
    @Auth() auth: AuthContext,
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantDto,
    @Req() req: PlatformRequest,
  ) {
    return this.tenants.update(auth, instanceId, id, dto, requestMeta(req));
  }

  @Post(':id/assign')
  @HttpCode(200)
  assign(
    @Auth() auth: AuthContext,
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignTenantDto,
    @Req() req: PlatformRequest,
  ) {
    return this.tenants.assign(auth, instanceId, id, dto, requestMeta(req));
  }

  @Post(':id/activation-code')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  regenerateActivationCode(
    @Auth() auth: AuthContext,
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformRequest,
  ) {
    return this.tenants.regenerateActivationCode(
      auth,
      instanceId,
      id,
      requestMeta(req),
    );
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  suspend(
    @Auth() auth: AuthContext,
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: PlatformRequest,
  ) {
    return this.tenants.suspend(auth, instanceId, id, dto, requestMeta(req));
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  reactivate(
    @Auth() auth: AuthContext,
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: PlatformRequest,
  ) {
    return this.tenants.reactivate(auth, instanceId, id, dto, requestMeta(req));
  }

  @Post(':id/delete')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  remove(
    @Auth() auth: AuthContext,
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: PlatformRequest,
  ) {
    return this.tenants.remove(auth, instanceId, id, dto, requestMeta(req));
  }
}
