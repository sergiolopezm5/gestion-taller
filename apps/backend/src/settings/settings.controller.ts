import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Put,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
  ValidationPipe,
} from '@nestjs/common';
import { SafeFileInterceptor } from '../common/http/safe-file-interceptor';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  CurrentUser,
  CurrentUserDecorator,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { BrandingService } from './branding.service';
import { UpdateBrandingDto } from './dto/update-branding.dto';
import { UpdateTenantSettingsDto } from './dto/update-tenant-settings.dto';
import { LOGO_MAX_BYTES, UploadedLogo } from './lib/logo';
import { LogoUploadErrorsFilter } from './logo-upload-errors.filter';
import { SettingsService } from './settings.service';

/**
 * Logo en memoria (sin `storage` ni `dest`: multer usa `memoryStorage`, nunca toca el disco),
 * un solo fichero `logo` de 2 MB y ningún campo de texto. `parts: 2` y no 1: con multer el
 * propio fichero cuenta para el límite y con `parts: 1` rechazaría hasta la subida correcta;
 * el segundo cupo no sirve para nada porque `fields: 0` y `files: 1` cortan antes cualquier
 * otra parte.
 */
export const LOGO_UPLOAD_OPTIONS = {
  limits: { fileSize: LOGO_MAX_BYTES, files: 1, fields: 0, parts: 2 },
};

@Controller('settings')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class SettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    private readonly branding: BrandingService,
  ) {}

  @Get()
  get(@TenantId() tenantId: string) {
    return this.settingsService.getOrCreateByTenant(tenantId);
  }

  @Get('appearance')
  @Roles()
  async getAppearance(@TenantId() tenantId: string) {
    const [appearance, branding] = await Promise.all([
      this.settingsService.getAppearanceByTenant(tenantId),
      this.branding.getSummary(tenantId),
    ]);
    return { ...appearance, branding };
  }

  /** Tarifa por defecto para quien añade mano de obra (el asistente la propone). Solo lectura. */
  @Get('labor-defaults')
  @Roles('ADMIN', 'MECHANIC', 'RECEPTIONIST', 'ADMINISTRATION')
  getLaborDefaults(@TenantId() tenantId: string) {
    return this.settingsService.getLaborDefaultsByTenant(tenantId);
  }

  @Put()
  update(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateTenantSettingsDto,
  ) {
    return this.settingsService.upsertByTenant(tenantId, dto);
  }

  /** Sube el logo (PNG, JPEG o WebP): se valida, se re-codifica y se guardan los iconos. */
  @Put('logo')
  @UseInterceptors(SafeFileInterceptor('logo', LOGO_UPLOAD_OPTIONS))
  @UseFilters(LogoUploadErrorsFilter)
  uploadLogo(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @UploadedFile() logo?: UploadedLogo,
  ) {
    return this.branding.uploadLogo(tenantId, user.userId, logo);
  }

  @Delete('logo')
  deleteLogo(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.branding.deleteLogo(tenantId, user.userId);
  }

  /** Nombre corto de la app instalada (≤ 12); `null` o vacío lo borra (se deriva del nombre); si no llega, no cambia. */
  @Patch('branding')
  updateBranding(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateBrandingDto,
  ) {
    return this.branding.updateShortName(tenantId, dto.appShortName);
  }
}
