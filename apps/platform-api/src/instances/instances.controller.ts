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
import { TransitionDto } from '../common/dto/transition.dto';
import { requestMeta } from '../common/http/request-meta';
import {
  CreateDedicatedInstanceDto,
  CreateSaasInstanceDto,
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
}
