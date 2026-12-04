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
import { ReasonDto, TransitionDto } from '../common/dto/transition.dto';
import { requestMeta } from '../common/http/request-meta';
import {
  CreateDedicatedInstanceDto,
  CreateSaasInstanceDto,
  ListAlertsDto,
  ListInstancesDto,
  UpdateInstanceDto,
} from './dto/instance.dto';
import { InstancesService } from './instances.service';

@Controller('instances')
@Roles('OWNER', 'SUPPORT')
export class InstancesController {
  constructor(private readonly instances: InstancesService) {}

  @Get()
  list(@Query() query: ListInstancesDto) {
    return this.instances.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.instances.get(id);
  }

  @Post()
  createDedicated(
    @Auth() auth: AuthContext,
    @Body() dto: CreateDedicatedInstanceDto,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.createDedicated(auth, dto, requestMeta(req));
  }

  @Post('saas')
  @Roles('OWNER')
  @RequireReauth()
  createSaas(
    @Auth() auth: AuthContext,
    @Body() dto: CreateSaasInstanceDto,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.createSaas(auth, dto, requestMeta(req));
  }

  @Patch(':id')
  update(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInstanceDto,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.update(auth, id, dto, requestMeta(req));
  }

  @Post(':id/registration-token')
  @HttpCode(200)
  regenerateRegistrationToken(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.regenerateRegistrationToken(
      auth,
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
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionDto,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.suspend(auth, id, dto, requestMeta(req));
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  reactivate(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionDto,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.reactivate(auth, id, dto, requestMeta(req));
  }

  @Post(':id/delete')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  remove(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionDto,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.remove(auth, id, dto, requestMeta(req));
  }

  @Post(':id/key/rotation')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  requestKeyRotation(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.requestKeyRotation(auth, id, dto, requestMeta(req));
  }

  @Post(':id/key/revoke')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  revokeKey(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionDto,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.revokeKey(auth, id, dto, requestMeta(req));
  }

  @Get(':id/alerts')
  listAlerts(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListAlertsDto,
  ) {
    return this.instances.listAlerts(id, query);
  }

  @Post(':id/alerts/:alertId/resolve')
  @HttpCode(200)
  resolveAlert(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('alertId', ParseUUIDPipe) alertId: string,
    @Req() req: PlatformRequest,
  ) {
    return this.instances.resolveAlert(auth, id, alertId, requestMeta(req));
  }
}
