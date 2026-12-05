import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { APP_KEY_PATTERN, BrandingService } from './branding.service';
import { PublicPwaRateLimiter } from './lib/rate-limiters';

/** Cuerpo único de todos los 404 de este controlador: no distingue el motivo (SEC-37). */
const NOT_FOUND_BODY = JSON.stringify({ message: 'Not found' });

/**
 * Endpoints públicos de la marca del taller (T-0035 el logo; T-0036 añadirá el manifiesto y los
 * iconos). Sin sesión: la clave de 24 caracteres del taller es lo único que se pide. No devuelven
 * ningún dato del taller salvo la imagen.
 */
@Controller('public/pwa')
export class PublicPwaController {
  constructor(
    private readonly branding: BrandingService,
    private readonly limiter: PublicPwaRateLimiter,
  ) {}

  /**
   * PÚBLICO. Logo del taller (lado mayor ≤ 512) para la barra de la app y el login de la PWA.
   * Orden: limitador por IP, formato de la clave (sin tocar la BD si es mala) y búsqueda. Clave
   * mal formada, inexistente o sin logo dan el mismo 404.
   */
  @Get(':key/logo.png')
  async logo(
    @Param('key') key: string,
    @Query('v') v: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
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
      return;
    }
    if (!APP_KEY_PATTERN.test(key)) return this.notFound(res);
    const logo = await this.branding.findPublicLogo(key);
    if (!logo) return this.notFound(res);

    // `immutable` solo si la versión pedida es la actual; si no, se sirve la actual con poca caché.
    const immutable = v === String(logo.version);
    const etag = `"logo-${logo.version}"`;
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
    res.status(200).send(logo.data);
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
