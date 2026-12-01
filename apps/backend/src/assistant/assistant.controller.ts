import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
  ValidationPipe,
} from '@nestjs/common';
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
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantRateLimitInterceptor } from './assistant-rate-limit.interceptor';
import { AssistantSettingsService } from './assistant-settings.service';
import {
  CreateDraftDto,
  ListDraftsQueryDto,
  RejectDraftDto,
  UpdateAssistantSettingsDto,
  UpdateDraftDto,
} from './dto/assistant.dto';

/** Todos los roles usan el asistente; SUPERADMIN entra por implicar ADMIN. */
const ASSISTANT_ROLES: Role[] = [
  'MECHANIC',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'ADMIN',
];

const pipe = () => new ValidationPipe({ transform: true, whitelist: true });
const actorOf = (user: CurrentUser) => ({
  userId: user.userId,
  role: user.role,
});

@Controller('assistant')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class AssistantController {
  constructor(
    private readonly drafts: AssistantDraftsService,
    private readonly settings: AssistantSettingsService,
  ) {}

  @Get('capabilities')
  @Roles(...ASSISTANT_ROLES)
  capabilities(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.settings.getCapabilities(tenantId, user.role);
  }

  @Get('settings')
  @Roles('ADMIN')
  getSettings(@TenantId() tenantId: string) {
    return this.settings.get(tenantId);
  }

  @Patch('settings')
  @Roles('ADMIN')
  updateSettings(
    @TenantId() tenantId: string,
    @Body(pipe()) dto: UpdateAssistantSettingsDto,
  ) {
    return this.settings.update(tenantId, dto);
  }

  @Post('drafts')
  @Roles(...ASSISTANT_ROLES)
  @UseInterceptors(AssistantRateLimitInterceptor)
  createDraft(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(pipe()) dto: CreateDraftDto,
  ) {
    return this.drafts.create(tenantId, actorOf(user), dto);
  }

  @Get('drafts')
  @Roles(...ASSISTANT_ROLES)
  listDrafts(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Query(pipe()) query: ListDraftsQueryDto,
  ) {
    return this.drafts.list(tenantId, actorOf(user), query);
  }

  @Get('drafts/:id')
  @Roles(...ASSISTANT_ROLES)
  getDraft(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.get(tenantId, actorOf(user), id);
  }

  @Patch('drafts/:id')
  @Roles(...ASSISTANT_ROLES)
  updateDraft(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(pipe()) dto: UpdateDraftDto,
  ) {
    return this.drafts.update(tenantId, actorOf(user), id, dto);
  }

  @Post('drafts/:id/confirm')
  @Roles(...ASSISTANT_ROLES)
  confirm(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.confirm(tenantId, actorOf(user), id);
  }

  @Post('drafts/:id/approve')
  @Roles('ADMIN')
  approve(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.approve(tenantId, actorOf(user), id);
  }

  @Post('drafts/:id/reject')
  @Roles('ADMIN')
  reject(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(pipe()) dto: RejectDraftDto,
  ) {
    return this.drafts.reject(tenantId, actorOf(user), id, dto.reason);
  }

  @Post('drafts/:id/discard')
  @Roles(...ASSISTANT_ROLES)
  discard(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.discard(tenantId, actorOf(user), id);
  }
}
