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
import { ChangeRoleDto, CreateTeamUserDto } from './dto/team.dto';
import { TeamService } from './team.service';

@Controller('team')
@Roles('OWNER')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  list() {
    return this.team.list();
  }

  @Post()
  @RequireReauth()
  create(
    @Auth() auth: AuthContext,
    @Body() dto: CreateTeamUserDto,
    @Req() req: PlatformRequest,
  ) {
    return this.team.create(auth, dto, requestMeta(req));
  }

  @Patch(':id/role')
  @RequireReauth()
  changeRole(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeRoleDto,
    @Req() req: PlatformRequest,
  ) {
    return this.team.changeRole(auth, id, dto.role, requestMeta(req));
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequireReauth()
  deactivate(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformRequest,
  ) {
    return this.team.deactivate(auth, id, requestMeta(req));
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  @RequireReauth()
  reactivate(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformRequest,
  ) {
    return this.team.reactivate(auth, id, requestMeta(req));
  }

  @Post(':id/reset-2fa')
  @HttpCode(200)
  @RequireReauth()
  resetTwoFactor(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformRequest,
  ) {
    return this.team.resetTwoFactor(auth, id, requestMeta(req));
  }

  @Post(':id/revoke-sessions')
  @HttpCode(200)
  @RequireReauth()
  revokeSessions(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformRequest,
  ) {
    return this.team.revokeSessions(auth, id, requestMeta(req));
  }
}
