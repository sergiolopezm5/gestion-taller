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
import { requestMeta } from '../common/http/request-meta';
import { ReasonDto } from '../common/dto/transition.dto';
import { ClientsService } from './clients.service';
import {
  CreateClientDto,
  ListClientsDto,
  UpdateClientDto,
} from './dto/client.dto';

@Controller('clients')
@Roles('OWNER', 'SUPPORT')
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get()
  list(@Query() query: ListClientsDto) {
    return this.clients.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.clients.get(id);
  }

  @Post()
  create(
    @Auth() auth: AuthContext,
    @Body() dto: CreateClientDto,
    @Req() req: PlatformRequest,
  ) {
    return this.clients.create(auth, dto, requestMeta(req));
  }

  @Patch(':id')
  update(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClientDto,
    @Req() req: PlatformRequest,
  ) {
    return this.clients.update(auth, id, dto, requestMeta(req));
  }

  @Post(':id/delete')
  @HttpCode(200)
  @Roles('OWNER')
  @RequireReauth()
  remove(
    @Auth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: PlatformRequest,
  ) {
    return this.clients.remove(auth, id, dto.reason, requestMeta(req));
  }
}
