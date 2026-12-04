import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { AuthContext, PlatformRequest } from '../common/auth-context';
import { Auth, RequireReauth, Roles } from '../common/decorators';
import { requestMeta } from '../common/http/request-meta';
import { CreatePlanDto, UpdatePlanDto } from './dto/plan.dto';
import { PlansService } from './plans.service';

@Controller('plans')
@Roles('OWNER', 'SUPPORT')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  list() {
    return this.plans.list();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.plans.get(id);
  }

  @Post()
  @Roles('OWNER')
  @RequireReauth()
  create(
    @Auth() auth: AuthContext,
    @Body() dto: CreatePlanDto,
    @Req() req: PlatformRequest,
  ) {
    return this.plans.create(auth, dto, requestMeta(req));
  }

  @Patch(':id')
  @Roles('OWNER')
  @RequireReauth()
  update(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlanDto,
    @Req() req: PlatformRequest,
  ) {
    return this.plans.update(auth, id, dto, requestMeta(req));
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  deactivate(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformRequest,
  ) {
    return this.plans.deactivate(auth, id, requestMeta(req));
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  reactivate(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformRequest,
  ) {
    return this.plans.reactivate(auth, id, requestMeta(req));
  }
}
