import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DisplayScreenTheme } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { TokenRateLimiter } from '../settings/lib/rate-limiters';
import { ShopDayService } from '../shop-day/shop-day.service';

const SERVER_VERSION = new Date().toISOString();
const SCREEN_SELECT = {
  id: true,
  name: true,
  theme: true,
  sizeInches: true,
  tokenPreview: true,
  lastSeenAt: true,
  revokedAt: true,
  createdAt: true,
} as const;

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Pantallas TV: cada una tiene un enlace secreto de solo lectura. El token
 * solo se muestra al crearlo/regenerarlo; en base de datos se guarda su hash.
 */
/** Quita teléfono y notas de un elemento de la TV (la pantalla es pública, solo por token). */
function withoutPrivateFields<
  T extends { customerPhone: unknown; notes: unknown },
>(item: T) {
  const { customerPhone, notes, ...rest } = item;
  void customerPhone;
  void notes;
  return rest;
}

/**
 * Logo que la TV debe pintar: el subido (por la ruta de la propia TV, que no expone la clave del
 * taller) o, sin logo subido, la antigua `companyLogoUrl` solo si es `https:` (D-254, SEC-10).
 */
function logoUrlFor(
  token: string,
  logoVersion: number | undefined,
  legacyUrl: string | null | undefined,
) {
  if (logoVersion !== undefined)
    return `/api/display/${encodeURIComponent(token)}/logo.png?v=${logoVersion}`;
  if (!legacyUrl) return null;
  try {
    return new URL(legacyUrl).protocol === 'https:' ? legacyUrl : null;
  } catch {
    return null;
  }
}

@Injectable()
export class DisplayScreensService {
  /** 120 por minuto y token, con mapa acotado que no se vacía entero. */
  readonly limiter = new TokenRateLimiter();

  constructor(
    private readonly prisma: PrismaService,
    private readonly shopDay: ShopDayService,
  ) {}

  list(tenantId: string) {
    return this.prisma.displayScreen.findMany({
      where: TenantPrisma.where(tenantId),
      orderBy: [
        { revokedAt: { sort: 'asc', nulls: 'first' } },
        { createdAt: 'asc' },
      ],
      select: SCREEN_SELECT,
    });
  }

  async create(tenantId: string, name: string) {
    const token = randomBytes(24).toString('base64url');
    const screen = await this.prisma.displayScreen.create({
      data: TenantPrisma.createData(tenantId, {
        name: name.trim() || 'TV del taller',
        tokenHash: hashToken(token),
        tokenPreview: token.slice(-4),
      }),
      select: SCREEN_SELECT,
    });
    return { ...screen, token };
  }

  async regenerate(tenantId: string, id: string) {
    await this.requireScreen(tenantId, id);
    const token = randomBytes(24).toString('base64url');
    const screen = await this.prisma.displayScreen.update({
      where: { id },
      data: {
        tokenHash: hashToken(token),
        tokenPreview: token.slice(-4),
        revokedAt: null,
        lastSeenAt: null,
      },
      select: SCREEN_SELECT,
    });
    return { ...screen, token };
  }

  /** Nombre, tema y tamaño en pulgadas de una pantalla. */
  async update(
    tenantId: string,
    id: string,
    dto: {
      name?: string;
      theme?: DisplayScreenTheme;
      sizeInches?: number | null;
    },
  ) {
    await this.requireScreen(tenantId, id);
    return this.prisma.displayScreen.update({
      where: { id },
      data: {
        ...(dto.name !== undefined
          ? { name: dto.name.trim() || 'TV del taller' }
          : {}),
        ...(dto.theme ? { theme: dto.theme } : {}),
        ...(dto.sizeInches !== undefined ? { sizeInches: dto.sizeInches } : {}),
      },
      select: SCREEN_SELECT,
    });
  }

  async revoke(tenantId: string, id: string) {
    await this.requireScreen(tenantId, id);
    await this.prisma.displayScreen.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  /** Datos para la TV (sin datos de contacto ni notas internas). */
  async getTodayForToken(token: string) {
    const screen = await this.authenticate(token);

    const now = new Date();
    if (
      !screen.lastSeenAt ||
      now.getTime() - screen.lastSeenAt.getTime() > 60_000
    ) {
      await this.prisma.displayScreen.update({
        where: { id: screen.id },
        data: { lastSeenAt: now },
      });
    }

    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId: screen.tenantId },
      select: {
        companyName: true,
        companyLogoUrl: true,
        brandColor: true,
        tvShowCustomerName: true,
        tvRotationSeconds: true,
      },
    });
    // ¿Hay logo subido? Sin `Bytes`: solo la versión, para la URL con la que la TV lo pide.
    const branding = await this.prisma.tenantBranding.findFirst({
      where: TenantPrisma.where(screen.tenantId, { logoPng: { not: null } }),
      select: { logoVersion: true },
    });
    // El día de trabajo: hoy o, si hoy está cerrado, el próximo día abierto.
    const day = await this.shopDay.getDay(screen.tenantId, undefined, {
      showCustomerName: settings?.tvShowCustomerName ?? false,
      anchor: 'work',
    });

    return {
      serverVersion: SERVER_VERSION,
      screen: {
        name: screen.name,
        theme: screen.theme,
        sizeInches: screen.sizeInches,
      },
      shop: {
        name: settings?.companyName ?? null,
        logoUrl: logoUrlFor(
          token,
          branding?.logoVersion,
          settings?.companyLogoUrl,
        ),
        brandColor: settings?.brandColor ?? null,
      },
      rotationSeconds: settings?.tvRotationSeconds ?? 15,
      day: {
        ...day,
        arrivals: day.arrivals.map(
          ({ customerPhone: _phone, notes: _notes, ...arrival }) => arrival,
        ),
        // Llegadas sin hora: igual que las demás, sin teléfono ni notas en una pantalla pública.
        arrivalsWithoutTime: day.arrivalsWithoutTime.map(withoutPrivateFields),
        vehicles: day.vehicles.map(
          ({ customerPhone: _phone, notes: _notes, ...vehicle }) => vehicle,
        ),
      },
    };
  }

  /** Logo del taller para la cabecera de la TV; mismo token, revocación y limitador que `today`. */
  async getLogoForToken(token: string): Promise<Buffer> {
    const screen = await this.authenticate(token);
    const branding = await this.prisma.tenantBranding.findUnique({
      where: { tenantId: screen.tenantId },
      select: { logoPng: true },
    });
    if (!branding?.logoPng) throw new NotFoundException('Logo no encontrado');
    return Buffer.from(branding.logoPng);
  }

  /** Limitador por token y comprobación de que la pantalla existe y no está revocada. */
  private async authenticate(token: string) {
    this.rateLimit(token);
    const screen = await this.prisma.displayScreen.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!screen || screen.revokedAt)
      throw new UnauthorizedException('Pantalla no autorizada o revocada');
    return screen;
  }

  private rateLimit(token: string) {
    if (!this.limiter.check(hashToken(token)).ok) {
      throw new HttpException(
        'Demasiadas peticiones',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async requireScreen(tenantId: string, id: string) {
    const screen = await this.prisma.displayScreen.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!screen) throw new NotFoundException('Pantalla no encontrada');
    return screen;
  }
}
