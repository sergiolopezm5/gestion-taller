import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { SafeFileInterceptor } from '../common/http/safe-file-interceptor';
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
import { AssistantErrorsFilter } from './assistant-errors.filter';
import { AssistantLookupService } from './assistant-lookup.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantSettingsService } from './assistant-settings.service';
import { AssistantTranscriberService } from './assistant-transcriber.service';
import {
  CreateDraftDto,
  ListDraftsQueryDto,
  LookupQueryDto,
  RedictateDraftDto,
  RejectDraftDto,
  UpdateAssistantSettingsDto,
  UpdateDraftDto,
} from './dto/assistant.dto';
import { AUDIO_MAX_BYTES, UploadedAudio } from './lib/audio';

/** Todos los roles usan el asistente; SUPERADMIN entra por implicar ADMIN. */
const ASSISTANT_ROLES: Role[] = [
  'MECHANIC',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'ADMIN',
];

/**
 * Audio en memoria (sin `storage` ni `dest`, multer usa `memoryStorage`: nunca toca el disco),
 * un solo fichero `audio` de 2 MB y pocos campos de texto.
 */
export const AUDIO_UPLOAD_OPTIONS = {
  limits: {
    fileSize: AUDIO_MAX_BYTES,
    files: 1,
    fields: 5,
    fieldSize: 4096,
    fieldNameSize: 100,
  },
};

const pipe = () => createValidationPipe();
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
    private readonly transcriber: AssistantTranscriberService,
    private readonly lookup: AssistantLookupService,
    private readonly limiter: AssistantRateLimiterService,
  ) {}

  @Get('capabilities')
  @Roles(...ASSISTANT_ROLES)
  capabilities(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.settings.getCapabilities(tenantId, user.role);
  }

  /** Busca OT abiertas para la duda de OT (todos los roles del asistente). */
  @Get('lookup/work-orders')
  @Roles(...ASSISTANT_ROLES)
  @UseFilters(AssistantErrorsFilter)
  lookupWorkOrders(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Query(pipe()) query: LookupQueryDto,
  ) {
    this.limiter.acquireLookup(tenantId, user.userId);
    return this.lookup.workOrders(tenantId, query);
  }

  /** Busca vehículos para «crear OT»; solo quien puede crear OT (D-093). */
  @Get('lookup/vehicles')
  @Roles('RECEPTIONIST', 'ADMIN')
  @UseFilters(AssistantErrorsFilter)
  lookupVehicles(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Query(pipe()) query: LookupQueryDto,
  ) {
    this.limiter.acquireLookup(tenantId, user.userId);
    return this.lookup.vehicles(tenantId, query);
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

  /** Prueba la clave de voz a texto con un WAV de silencio generado en memoria. */
  @Post('settings/test')
  @Roles('ADMIN')
  @UseFilters(AssistantErrorsFilter)
  testSettings(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.transcriber.testConnection(tenantId, user.userId);
  }

  /** JSON `{ text }` o `multipart/form-data` con el campo `audio`. */
  @Post('drafts')
  @Roles(...ASSISTANT_ROLES)
  @UseInterceptors(SafeFileInterceptor('audio', AUDIO_UPLOAD_OPTIONS))
  @UseFilters(AssistantErrorsFilter)
  createDraft(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(pipe()) dto: CreateDraftDto,
    @UploadedFile() audio?: UploadedAudio,
  ) {
    return this.drafts.create(tenantId, actorOf(user), dto, audio);
  }

  /** "Volver a hablar": JSON `{ revision, text }` o `multipart` con `audio` y `revision`. */
  @Post('drafts/:id/redictate')
  @Roles(...ASSISTANT_ROLES)
  @UseInterceptors(SafeFileInterceptor('audio', AUDIO_UPLOAD_OPTIONS))
  @UseFilters(AssistantErrorsFilter)
  redictate(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(pipe()) dto: RedictateDraftDto,
    @UploadedFile() audio?: UploadedAudio,
  ) {
    return this.drafts.redictate(tenantId, actorOf(user), id, dto, audio);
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
