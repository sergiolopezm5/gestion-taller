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
import { Lru } from './lib/lru';
import { LogoUploadRateLimiter } from './lib/rate-limiters';
import { SerialQueue } from './lib/serial-queue';

/** Clave pública del taller: 24 caracteres base64url (D-247). */
export const APP_KEY_PATTERN = /^[A-Za-z0-9_-]{24}$/;
const APP_NAME_MAX = 45;
const KEY_ATTEMPTS = 3;

/** Nunca incluye los `Bytes`: solo el endpoint del fichero los lee. */
const SUMMARY_SELECT = {
  appKey: true,
  appShortName: true,
  logoVersion: true,
} as const;

/** Un solo procesado de imagen a la vez por proceso (D-253). */
const imageQueue = new SerialQueue();

export interface BrandingSummary {
  appKey: string;
  appName: string;
  appShortName: string | null;
  logoVersion: number;
  /** `logoVersion` sube también al borrar; esto dice si hay logo ahora mismo. */
  hasLogo: boolean;
}

export interface PublicLogo {
  data: Buffer;
  version: number;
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
    const companyName = tenant.settings?.companyName?.trim();
    return {
      appKey: branding.appKey,
      appName: (companyName || tenant.name.trim()).slice(0, APP_NAME_MAX),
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
    this.uploadLimiter.acquire(tenantId, userId);

    let derivatives: LogoDerivatives;
    try {
      derivatives = await imageQueue.run(async () => {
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
   * Logo público por clave. `null` si la clave no existe o no tiene logo (el controlador
   * responde igual en ambos casos). Primero una consulta ligera sin `Bytes`; el fichero solo
   * se lee de la BD si no está en la caché LRU (clave: tenant, fichero y versión).
   */
  async findPublicLogo(appKey: string): Promise<PublicLogo | null> {
    const meta = await this.prisma.tenantBranding.findFirst({
      where: { appKey, logoPng: { not: null } },
      select: { tenantId: true, logoVersion: true },
    });
    if (!meta) return null;
    const cached = this.cache.get(
      this.cacheKey(meta.tenantId, meta.logoVersion),
    );
    if (cached) return { data: cached, version: meta.logoVersion };
    const row = await this.prisma.tenantBranding.findUnique({
      where: { tenantId: meta.tenantId },
      select: { logoPng: true, logoVersion: true },
    });
    if (!row?.logoPng) return null;
    // Versión y bytes salen de la misma lectura: la caché nunca mezcla uno con otra.
    const data = Buffer.from(row.logoPng);
    this.cache.set(this.cacheKey(meta.tenantId, row.logoVersion), data);
    return { data, version: row.logoVersion };
  }

  private cacheKey(tenantId: string, version: number) {
    return `${tenantId}:logo:${version}`;
  }
}
