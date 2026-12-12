import { Body, Controller, Delete, Get, Param, Patch, Post, Res, UseGuards } from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import type { Response } from 'express';
import { DisplayScreenTheme } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { DisplayScreensService } from './display-screens.service';

class CreateDisplayScreenDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;
}

class UpdateDisplayScreenDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsEnum(DisplayScreenTheme)
  theme?: DisplayScreenTheme;

  /** Pulgadas de la TV; `null` lo borra. */
  @IsOptional()
  @IsInt()
  @Min(20)
  @Max(120)
  sizeInches?: number | null;
}

const pipe = createValidationPipe();

/** Gestión de pantallas (solo administradores). */
@Controller('display-screens')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles('ADMIN')
export class DisplayScreensController {
  constructor(private readonly service: DisplayScreensService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.service.list(tenantId);
  }

  @Post()
  create(@TenantId() tenantId: string, @Body(pipe) dto: CreateDisplayScreenDto) {
    return this.service.create(tenantId, dto.name ?? 'TV del taller');
  }

  /** Nombre, tema (oscuro o claro) y tamaño en pulgadas de una pantalla. */
  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body(pipe) dto: UpdateDisplayScreenDto) {
    return this.service.update(tenantId, id, dto);
  }

  @Post(':id/regenerate')
  regenerate(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.regenerate(tenantId, id);
  }

  @Delete(':id')
  revoke(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.revoke(tenantId, id);
  }
}

/** Lectura pública para la TV: el token del enlace es la credencial. */
@Controller('display')
export class PublicDisplayController {
  constructor(private readonly service: DisplayScreensService) {}

  @Get(':token/today')
  today(@Param('token') token: string) {
    return this.service.getTodayForToken(token);
  }

  /** Logo de la cabecera de la TV. Privado y de un día: nunca `public` ni `immutable`. */
  @Get(':token/logo.png')
  async logo(@Param('token') token: string, @Res() res: Response) {
    const png = await this.service.getLogoForToken(token);
    res.set({
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.status(200).send(png);
  }
}
