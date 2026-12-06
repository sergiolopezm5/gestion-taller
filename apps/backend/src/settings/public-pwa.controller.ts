import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  APP_KEY_PATTERN,
  BrandingService,
  PublicFileField,
} from './branding.service';
import { buildManifest, manifestEtag } from './lib/manifest';
import { PublicPwaRateLimiter } from './lib/rate-limiters';

/** Cuerpo único de todos los 404 de este controlador: no distingue el motivo (SEC-37). */
const NOT_FOUND_BODY = JSON.stringify({ message: 'Not found' });

/** Lista blanca de `:file` → columna. Cualquier otro valor es 404 sin tocar la BD. */
const ICON_FILES = new Map<string, { field: PublicFileField; etag: string }>([
  ['icon-192.png', { field: 'icon192Png', etag: 'icon-192' }],
  ['icon-512.png', { field: 'icon512Png', etag: 'icon-512' }],
  ['maskable-512.png', { field: 'maskable512Png', etag: 'maskable-512' }],
  ['apple-touch-icon.png', { field: 'appleTouch180Png', etag: 'apple-180' }],
  ['favicon-32.png', { field: 'favicon32Png', etag: 'favicon-32' }],
]);

/**
 * Endpoints públicos de la marca del taller: manifiesto, iconos y logo. Sin sesión: la clave de
 * 24 caracteres del taller es lo único que se pide. No devuelven ningún dato del taller salvo lo
 * que lista el manifiesto (nombre, color e iconos).
 */
@Controller('public/pwa')
export class PublicPwaController {
  constructor(
    private readonly branding: BrandingService,
    private readonly limiter: PublicPwaRateLimiter,
  ) {}

  /**
   * PÚBLICO. Manifiesto de la PWA del taller. Orden: limitador por IP, formato de la clave (sin
   * tocar la BD si es mala) y búsqueda. Clave mal formada o inexistente dan el mismo 404.
   */
  @Get(':key/manifest.webmanifest')
  async manifest(
    @Param('key') key: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!this.admit(key, req, res)) return;
    const data = await this.branding.findPublicManifest(key);
    if (!data) return this.notFound(res);

    const json = JSON.stringify(
      buildManifest({
        brandingId: data.brandingId,
        appKey: data.appKey,
        appName: data.appName,
        appShortName: data.appShortName,
        logoVersion: data.logoVersion,
        hasLogo: data.hasLogo,
        brandColor: data.brandColor,
      }),
    );
    const etag = manifestEtag(data.logoVersion, json);
    res.set({
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      ETag: etag,
    });
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.status(200).send(json);
  }

  /**
   * PÚBLICO. Iconos de la PWA (192, 512, maskable, Apple 180 y favicon 32). `:file` fuera de la
   * lista blanca, clave mal formada o inexistente y taller sin logo dan el mismo 404.
   */
  @Get(':key/icons/:file')
  async icon(
    @Param('key') key: string,
    @Param('file') file: string,
    @Query('v') v: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!this.admit(key, req, res)) return;
    const icon = ICON_FILES.get(file);
    if (!icon) return this.notFound(res);
    await this.sendFile(key, icon.field, icon.etag, v, req, res);
  }

  /**
   * PÚBLICO. Logo del taller (lado mayor ≤ 512) para la barra de la app y el login de la PWA.
   * Clave mal formada, inexistente o sin logo dan el mismo 404.
   */
  @Get(':key/logo.png')
  async logo(
    @Param('key') key: string,
    @Query('v') v: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!this.admit(key, req, res)) return;
    await this.sendFile(key, 'logoPng', 'logo', v, req, res);
  }

  /**
   * Cabeceras de seguridad, limitador por IP y formato de la clave, en este orden. Devuelve
   * `false` si ya ha respondido (429 o 404).
   */
  private admit(key: string, req: Request, res: Response): boolean {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Robots-Tag': 'noindex',
    });
    const limit = this.limiter.check(req.ip);
    if ('retryAfterSeconds' in limit) {
      res
        .status(429)
        .set({
          'Retry-After': String(limit.retryAfterSeconds),
          'Cache-Control': 'no-store',
        })
        .json({ statusCode: 429, message: 'Demasiadas peticiones' });
      return false;
    }
    if (!APP_KEY_PATTERN.test(key)) {
      this.notFound(res);
      return false;
    }
    return true;
  }

  private async sendFile(
    key: string,
    field: PublicFileField,
    etagName: string,
    v: unknown,
    req: Request,
    res: Response,
  ) {
    const file = await this.branding.findPublicFile(key, field);
    if (!file) return this.notFound(res);

    // `immutable` solo si la versión pedida es la actual; si no, se sirve la actual con poca caché.
    const immutable = v === String(file.version);
    const etag = `"${etagName}-${file.version}"`;
    res.set({
      'Content-Type': 'image/png',
      'Cache-Control': immutable
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=300',
      ETag: etag,
    });
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.status(200).send(file.data);
  }

  private notFound(res: Response) {
    res
      .status(404)
      .set({
        'Cache-Control': 'no-store',
        'Content-Type': 'application/json; charset=utf-8',
      })
      .send(NOT_FOUND_BODY);
  }
}
