import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  LogoDerivatives,
  processLogo,
  readLogoMetadata,
  UploadedLogo,
  validateLogoBytes,
} from './lib/logo';
import { deriveAppName } from './lib/manifest';
import { Lru } from './lib/lru';
import { LogoUploadRateLimiter } from './lib/rate-limiters';
import { LogoProcessingGate } from './lib/serial-queue';

/** Clave pública del taller: 24 caracteres base64url (D-247). */
export const APP_KEY_PATTERN = /^[A-Za-z0-9_-]{24}$/;
const KEY_ATTEMPTS = 3;

/** Nunca incluye los `Bytes`: solo el endpoint del fichero los lee. */
const SUMMARY_SELECT = {
  appKey: true,
  appShortName: true,
  logoVersion: true,
} as const;

/** Un solo procesado de imagen a la vez por proceso (D-253), con tope y uno por taller (SEC-36). */
const imageQueue = new LogoProcessingGate();

export interface BrandingSummary {
  appKey: string;
  appName: string;
  appShortName: string | null;
  logoVersion: number;
  /** `logoVersion` sube también al borrar; esto dice si hay logo ahora mismo. */
  hasLogo: boolean;
}

/** Columnas `bytea` que sirve el endpoint público (lista cerrada). */
export type PublicFileField =
  | 'logoPng'
  | 'icon192Png'
  | 'icon512Png'
  | 'maskable512Png'
  | 'appleTouch180Png'
  | 'favicon32Png';

export interface PublicFile {
  data: Buffer;
  version: number;
}

/** Datos del manifiesto público: sin `tenantId`, sin contacto y sin `Bytes`. */
export interface PublicManifestData {
  brandingId: string;
  appKey: string;
  appName: string;
  appShortName: string | null;
  logoVersion: number;
  hasLogo: boolean;
  brandColor: string | null;
}

@Injectable()
export class BrandingService {
  private readonly logger = new Logger(BrandingService.name);
  private readonly cache = new Lru<Buffer>(64);

  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadLimiter: LogoUploadRateLimiter,
  ) {}

  /** Marca del taller para `GET /settings/appearance`; crea la fila la primera vez. */
  async getSummary(tenantId: string): Promise<BrandingSummary> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        name: true,
        settings: { select: { companyName: true } },
        branding: { select: SUMMARY_SELECT },
      },
    });
    if (!tenant) throw new NotFoundException('Taller no encontrado');
    const branding = tenant.branding ?? (await this.ensureBranding(tenantId));
    const hasLogo =
      branding.logoVersion > 0 &&
      (await this.prisma.tenantBranding.findFirst({
        where: { tenantId, logoPng: { not: null } },
        select: { id: true },
      })) !== null;
    return {
      appKey: branding.appKey,
      appName: deriveAppName(tenant.settings?.companyName, tenant.name),
      appShortName: branding.appShortName,
      logoVersion: branding.logoVersion,
      hasLogo,
    };
  }

  /** Fila de marca del taller; la crea de forma perezosa con una clave nueva (3 intentos). */
  async ensureBranding(tenantId: string) {
    for (let attempt = 0; attempt < KEY_ATTEMPTS; attempt++) {
      const existing = await this.prisma.tenantBranding.findUnique({
        where: { tenantId },
        select: SUMMARY_SELECT,
      });
      if (existing) return existing;
      try {
        return await this.prisma.tenantBranding.create({
          data: { tenantId, appKey: randomBytes(18).toString('base64url') },
          select: SUMMARY_SELECT,
        });
      } catch (error) {
        // Otra petición creó la fila a la vez, o la clave chocó: se reintenta.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        )
          continue;
        throw error;
      }
    }
    throw new InternalServerErrorException(
      'No se ha podido crear la marca del taller',
    );
  }

  /** Valida, re-codifica y guarda el logo y los iconos en una sola escritura. */
  async uploadLogo(
    tenantId: string,
    userId: string,
    file: UploadedLogo | undefined,
  ): Promise<{ logoVersion: number }> {
    const { data, format } = validateLogoBytes(file);
    // Antes del limitador: un 429/503 por cola ocupada no gasta una de las 10 subidas por hora.
    imageQueue.assertAvailable(tenantId);
    this.uploadLimiter.acquire(tenantId, userId);

    let derivatives: LogoDerivatives;
    try {
      derivatives = await imageQueue.run(tenantId, async () => {
        await readLogoMetadata(data, format);
        return processLogo(data);
      });
    } catch (error) {
      // Solo contexto propio: ni el buffer ni el mensaje de libvips llegan al log.
      this.logger.warn(
        `Logo rechazado (tenant ${tenantId}, usuario ${userId}, ${data.length} bytes)`,
      );
      throw error;
    }

    await this.ensureBranding(tenantId);
    const [branding] = await this.prisma.$transaction([
      this.prisma.tenantBranding.update({
        where: { tenantId },
        data: {
          ...derivatives,
          logoVersion: { increment: 1 },
          logoUpdatedAt: new Date(),
          logoUpdatedByUserId: userId,
        },
        select: { logoVersion: true },
      }),
      // La URL antigua deja de usarse (D-254).
      this.prisma.tenantSettings.updateMany({
        where: { tenantId },
        data: { companyLogoUrl: null },
      }),
    ]);
    return { logoVersion: branding.logoVersion };
  }

  async deleteLogo(
    tenantId: string,
    userId: string,
  ): Promise<{ logoVersion: number }> {
    await this.ensureBranding(tenantId);
    const branding = await this.prisma.tenantBranding.update({
      where: { tenantId },
      data: {
        logoPng: null,
        icon192Png: null,
        icon512Png: null,
        maskable512Png: null,
        appleTouch180Png: null,
        favicon32Png: null,
        logoVersion: { increment: 1 },
        logoUpdatedAt: new Date(),
        logoUpdatedByUserId: userId,
      },
      select: { logoVersion: true },
    });
    return { logoVersion: branding.logoVersion };
  }

  /** `undefined` no cambia nada y devuelve el valor actual; `null` lo borra. */
  async updateShortName(
    tenantId: string,
    appShortName: string | null | undefined,
  ) {
    const current = await this.ensureBranding(tenantId);
    if (appShortName === undefined)
      return { appShortName: current.appShortName };
    return this.prisma.tenantBranding.update({
      where: { tenantId },
      data: { appShortName },
      select: { appShortName: true },
    });
  }

  /**
   * Fichero público por clave y columna. `null` si la clave no existe o no tiene ese fichero (el
   * controlador responde igual en ambos casos). Primero una consulta ligera sin `Bytes`; el
   * fichero solo se lee de la BD si no está en la caché LRU (clave: tenant, fichero y versión).
   */
  async findPublicFile(
    appKey: string,
    field: PublicFileField,
  ): Promise<PublicFile | null> {
    const meta = await this.prisma.tenantBranding.findFirst({
      where: { appKey, [field]: { not: null } },
      select: { tenantId: true, logoVersion: true },
    });
    if (!meta) return null;
    const cached = this.cache.get(
      this.cacheKey(meta.tenantId, field, meta.logoVersion),
    );
    if (cached) return { data: cached, version: meta.logoVersion };
    const row = await this.prisma.tenantBranding.findUnique({
      where: { tenantId: meta.tenantId },
      select: { [field]: true, logoVersion: true },
    });
    const bytes = row?.[field];
    if (!row || !bytes) return null;
    // Versión y bytes salen de la misma lectura: la caché nunca mezcla uno con otra.
    const data = Buffer.from(bytes);
    this.cache.set(this.cacheKey(meta.tenantId, field, row.logoVersion), data);
    return { data, version: row.logoVersion };
  }

  /** Datos del manifiesto por clave pública; `null` si la clave no existe. */
  async findPublicManifest(appKey: string): Promise<PublicManifestData | null> {
    const branding = await this.prisma.tenantBranding.findFirst({
      where: { appKey },
      select: {
        id: true,
        appKey: true,
        appShortName: true,
        logoVersion: true,
        tenant: {
          select: {
            name: true,
            settings: { select: { companyName: true, brandColor: true } },
          },
        },
      },
    });
    if (!branding) return null;
    // `logoVersion` sube también al borrar: hay logo solo si quedan bytes.
    const hasLogo =
      branding.logoVersion > 0 &&
      (await this.prisma.tenantBranding.findFirst({
        where: { appKey, logoPng: { not: null } },
        select: { id: true },
      })) !== null;
    return {
      brandingId: branding.id,
      appKey: branding.appKey,
      appName: deriveAppName(
        branding.tenant.settings?.companyName,
        branding.tenant.name,
      ),
      appShortName: branding.appShortName,
      logoVersion: branding.logoVersion,
      hasLogo,
      brandColor: branding.tenant.settings?.brandColor ?? null,
    };
  }

  private cacheKey(tenantId: string, field: string, version: number) {
    return `${tenantId}:${field}:${version}`;
  }
}
