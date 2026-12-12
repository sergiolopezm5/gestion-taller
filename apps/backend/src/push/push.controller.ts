import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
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
import { ListSubscriptionsQueryDto } from './dto/list-subscriptions-query.dto';
import { SubscribePushDto, UnsubscribePushDto } from './dto/subscribe-push.dto';
import { UpdatePushPreferencesDto } from './dto/update-push-preferences.dto';
import { PushPreferencesService } from './push-preferences.service';
import { PushSubscriptionsService } from './push-subscriptions.service';

const PUSH_ROLES: Role[] = [
  Role.ADMIN,
  Role.RECEPTIONIST,
  Role.ADMINISTRATION,
  Role.MECHANIC,
];

const pipe = () => createValidationPipe();

@Controller('push')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class PushController {
  constructor(
    private readonly subscriptions: PushSubscriptionsService,
    private readonly preferences: PushPreferencesService,
  ) {}

  @Get('config')
  @Roles(...PUSH_ROLES)
  getConfig() {
    return this.subscriptions.getConfig();
  }

  @Post('subscriptions')
  @Roles(...PUSH_ROLES)
  subscribe(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Headers('user-agent') userAgent: string | undefined,
    @Body(pipe()) dto: SubscribePushDto,
  ) {
    return this.subscriptions.subscribe(tenantId, user.userId, dto, userAgent);
  }

  @Delete('subscriptions')
  @Roles(...PUSH_ROLES)
  unsubscribe(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(pipe()) dto: UnsubscribePushDto,
  ) {
    return this.subscriptions.unsubscribe(tenantId, user.userId, dto.endpoint);
  }

  @Get('subscriptions')
  @Roles(...PUSH_ROLES)
  list(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Query(pipe()) query: ListSubscriptionsQueryDto,
  ) {
    return this.subscriptions.list(tenantId, user.userId, query.endpointHash);
  }

  // `all` va antes que `:id`: si no, Nest lo trataría como un id.
  @Delete('subscriptions/all')
  @Roles(...PUSH_ROLES)
  removeAll(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.subscriptions.removeAll(tenantId, user.userId);
  }

  @Delete('subscriptions/:id')
  @Roles(...PUSH_ROLES)
  removeOne(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.subscriptions.removeOne(tenantId, user.userId, id);
  }

  @Get('preferences')
  @Roles(...PUSH_ROLES)
  getPreferences(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.preferences.list(tenantId, user.userId);
  }

  @Put('preferences')
  @Roles(...PUSH_ROLES)
  updatePreferences(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(pipe()) dto: UpdatePushPreferencesDto,
  ) {
    return this.preferences.update(tenantId, user.userId, dto.items);
  }

  @Post('test')
  @Roles(...PUSH_ROLES)
  test(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.subscriptions.sendTest(tenantId, user.userId);
  }
}
