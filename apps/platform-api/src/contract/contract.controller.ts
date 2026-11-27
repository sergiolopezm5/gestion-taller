import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { requestMeta } from '../common/http/request-meta';
import {
  ContractRequest,
  CurrentInstance,
  InstanceAuth,
  RegistrationEndpoint,
} from './contract.decorators';
import { HeartbeatDto } from './dto/heartbeat.dto';
import { RegisterDto, RotateKeyDto } from './dto/register.dto';
import { HeartbeatService } from './heartbeat.service';
import { RegisterService } from './register.service';
import { RotateKeyService } from './rotate-key.service';

/**
 * API pública de las instancias (`/v1`). Se monta SOLO en la app de contrato. Todo endpoint exige
 * instancia autenticada (guard global) salvo `@RegistrationEndpoint()`.
 */
@Controller('v1')
export class ContractController {
  constructor(
    private readonly registerService: RegisterService,
    private readonly heartbeatService: HeartbeatService,
    private readonly rotateKeyService: RotateKeyService,
  ) {}

  @Post('register')
  @HttpCode(200)
  @RegistrationEndpoint()
  register(@Body() dto: RegisterDto, @Req() req: ContractRequest) {
    return this.registerService.register(dto, requestMeta(req));
  }

  @Post('heartbeat')
  @HttpCode(200)
  heartbeat(
    @CurrentInstance() auth: InstanceAuth,
    @Body() dto: HeartbeatDto,
    @Req() req: ContractRequest,
  ) {
    return this.heartbeatService.heartbeat(auth, dto, requestMeta(req));
  }

  @Post('rotate-key')
  @HttpCode(200)
  rotateKey(
    @CurrentInstance() auth: InstanceAuth,
    @Body() _dto: RotateKeyDto,
    @Req() req: ContractRequest,
  ) {
    return this.rotateKeyService.rotate(auth, requestMeta(req));
  }
}
