import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { parse } from 'node-html-parser';
import {
  AllowedTarget,
  hostAllowed,
  parseAllowedTargets,
  targetsAllow,
} from '../common/http/allowed-targets';
import {
  DownloadDeps,
  downloadLimited,
  DownloadError,
} from '../common/http/safe-download';
import { PrismaService } from '../prisma/prisma.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import {
  FLUIDS_IMAGE_DEPS,
  FLUIDS_LIMITS,
  FLUIDS_NOW,
  FluidProfileSource,
} from './lib/fluid-profile.types';
import { fluidsUserAgent } from './lib/fetch-json';
import { iadaSite } from './lib/iada-site';
import { requireFluidPlate } from './lib/plate';
import { processProductImage } from './lib/product-image';
import { IADA_SLUG, safeImageUrl } from './lib/product';

export const FLUIDS_IMAGE_NOT_FOUND = 'FLUIDS_IMAGE_NOT_FOUND';

/** Imagen lista para enviar; sin `data` si el cliente ya tiene esa versión (304). */
export interface FluidImageResult {
  etag: string;
  data?: Buffer;
}

type Outcome = { etag: string; data: Buffer } | null;

/** Mismo cuerpo para todo motivo: no revela si el producto existe en la tabla global. */
function notFound(): NotFoundException {
  return new NotFoundException({
    statusCode: 404,
    code: FLUIDS_IMAGE_NOT_FOUND,
    message: 'Imagen no disponible',
  });
}

/**
 * `FLUIDS_IMAGE_HOSTS`: cada entrada es `host` o `host/ruta/` (D-490). Las inválidas se ignoran.
 */
function imageHosts(): AllowedTarget[] {
  return parseAllowedTargets(process.env.FLUIDS_IMAGE_HOSTS);
}

/** ¿Admite la lista esta URL (host y, con prefijo, ruta)? */
function imageUrlAllowed(url: string, hosts: AllowedTarget[]): boolean {
  try {
    return targetsAllow(hosts, url, new URL(url));
  } catch {
    return false;
  }
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

const IADA_PAGE_MAX_BYTES = 2_000_000;

/** `If-None-Match` puede traer varios ETag, débiles (`W/`) o `*`. */
function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  return header
    .split(',')
    .map((t) => t.trim().replace(/^W\//, ''))
    .some((t) => t === '*' || t === etag);
}

/**
 * Imágenes de los botes de aceite de motor (T-0084, D-452, SEC-58). La tabla `FluidProductImage`
 * es global por instancia (sin `tenantId`), por eso lo primero es comprobar que el producto está
 * en un perfil guardado del taller; la URL de origen sale de ese perfil, nunca de la petición.
 * Fallos definitivos de la fuente → fila `MISSING` (se reintenta a los 7 días); transitorios →
 * sin fila y enfriamiento en memoria; configuración que no permite descargar → 404 sin fila.
 */
@Injectable()
export class FluidImageService {
  private readonly logger = new Logger(FluidImageService.name);
  private readonly inflight = new Map<string, Promise<Outcome>>();
  private readonly cooldown = new Map<string, number>();
  /** Hosts ya avisados como fuera de `FLUIDS_IMAGE_HOSTS` (un aviso por host y proceso). */
  private readonly warnedHosts = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly store: FluidProfileStore,
    private readonly limiter: FluidsLimiterService,
    @Optional()
    @Inject(FLUIDS_IMAGE_DEPS)
    private readonly deps: DownloadDeps = {},
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  async getImage(
    tenantId: string,
    rawPlate: string,
    source: FluidProfileSource,
    productId: string,
    ifNoneMatch?: string,
  ): Promise<FluidImageResult> {
    const plate = requireFluidPlate(rawPlate);
    const product = await this.store.findImageProduct(
      tenantId,
      plate,
      source,
      productId,
    );
    if (!product) throw notFound();

    const where = { source_productId: { source, productId } };
    const row = await this.prisma.fluidProductImage.findUnique({
      where,
      select: { status: true, etag: true, fetchedAt: true },
    });
    if (row?.status === 'OK' && row.etag) {
      if (etagMatches(ifNoneMatch, row.etag)) return { etag: row.etag };
      const full = await this.prisma.fluidProductImage.findUnique({
        where,
        select: { data: true },
      });
      if (full?.data) return { etag: row.etag, data: Buffer.from(full.data) };
    } else if (
      row?.status === 'MISSING' &&
      this.now() - row.fetchedAt.getTime() <
        FLUIDS_LIMITS.IMAGE_MISSING_RETRY_MS
    ) {
      throw notFound();
    }

    // Hay que descargar. Solo si la configuración y los interruptores lo permiten.
    const key = `${source}:${productId}`;
    if (!(await this.store.isEnabled(tenantId))) throw notFound();
    const hosts = imageHosts();
    if (hosts.length === 0) throw notFound();
    let imageUrl: string | undefined;
    if (source === 'IADA') {
      if (!iadaSite()) throw notFound();
      if (!IADA_SLUG.test(productId)) throw notFound();
    } else {
      imageUrl = safeImageUrl(product.imageUrl);
      const host = imageUrl ? hostOf(imageUrl) : undefined;
      if (!imageUrl || !host || !imageUrlAllowed(imageUrl, hosts)) {
        if (host) this.warnHostNotAllowed(source, host, hosts);
        throw notFound();
      }
    }
    if (this.inCooldown(key)) throw notFound();

    let pending = this.inflight.get(key);
    if (!pending) {
      if (this.limiter.imageQueueFull()) throw notFound(); // sin gastar cupo ni fila
      this.limiter.acquireImage(tenantId); // 429 si no hay cupo; quien se une no consume
      pending = this.limiter
        .runImage(() => this.download(source, productId, imageUrl, hosts))
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
    }
    const outcome = await pending;
    if (!outcome) throw notFound();
    if (etagMatches(ifNoneMatch, outcome.etag)) return { etag: outcome.etag };
    return outcome;
  }

  /**
   * Una imagen que `FLUIDS_IMAGE_HOSTS` no admite da 404 sin red. Se avisa una vez por host (solo
   * fuente y host, nunca la ruta de la URL, ni matrícula ni taller) para que se vea la
   * configuración que falta (T-0088: Motul sin `azupim01.motul.com`). Si el host está pero con
   * prefijo y la ruta queda fuera, se dice así, sin la ruta.
   */
  private warnHostNotAllowed(
    source: FluidProfileSource,
    host: string,
    hosts: AllowedTarget[],
  ): void {
    const known = hostAllowed(hosts, host);
    const key = known ? `${host}#ruta` : host;
    if (this.warnedHosts.has(key) || this.warnedHosts.size >= 100) return;
    this.warnedHosts.add(key);
    this.logger.warn(
      known
        ? `Imagen de fluidos no servida: fuente=${source} host=${host} con una ruta fuera del prefijo de FLUIDS_IMAGE_HOSTS`
        : `Imagen de fluidos no servida: fuente=${source} host=${host} no está en FLUIDS_IMAGE_HOSTS`,
    );
  }

  private inCooldown(key: string): boolean {
    const until = this.cooldown.get(key);
    if (until === undefined) return false;
    if (until <= this.now()) {
      this.cooldown.delete(key);
      return false;
    }
    return true;
  }

  private startCooldown(key: string): void {
    const now = this.now();
    if (this.cooldown.size >= 1000) {
      for (const [k, until] of this.cooldown) {
        if (until <= now) this.cooldown.delete(k);
      }
    }
    this.cooldown.set(key, now + FLUIDS_LIMITS.IMAGE_TRANSIENT_COOLDOWN_MS);
  }

  /** Descarga, procesa y guarda. `null` = no hay imagen (fila `MISSING` o enfriamiento). */
  private async download(
    source: FluidProfileSource,
    productId: string,
    knownUrl: string | undefined,
    hosts: AllowedTarget[],
  ): Promise<Outcome> {
    const key = `${source}:${productId}`;
    try {
      const url = knownUrl ?? (await this.resolveIadaImage(productId));
      if (!imageUrlAllowed(url, hosts))
        throw new DownloadError('transient', 'host');
      const downloaded = await downloadLimited(
        url,
        {
          allowedHosts: hosts,
          maxBytes: FLUIDS_LIMITS.IMAGE_MAX_BYTES,
          timeoutMs: FLUIDS_LIMITS.TIMEOUT_MS,
          userAgent: fluidsUserAgent(),
          accept: 'image/png,image/jpeg,image/webp',
        },
        this.deps,
      );
      const image = await processProductImage(
        downloaded.body,
        downloaded.contentType,
      );
      const fields = {
        status: 'OK' as const,
        contentType: 'image/webp',
        data: image.data,
        width: image.width,
        height: image.height,
        byteSize: image.byteSize,
        etag: image.etag,
        fetchedAt: new Date(this.now()),
      };
      await this.prisma.fluidProductImage.upsert({
        where: { source_productId: { source, productId } },
        create: { source, productId, ...fields },
        update: fields,
        select: { id: true },
      });
      return { etag: image.etag, data: image.data };
    } catch (error) {
      const failure = this.classify(error);
      if (!failure) throw error;
      this.logger.warn(
        `Imagen de fluidos no disponible: fuente=${source} tipo=${failure.kind} motivo=${failure.reason}${failure.status ? ` estado=${failure.status}` : ''}`,
      );
      if (failure.kind === 'transient') {
        this.startCooldown(key);
        return null;
      }
      const fields = {
        status: 'MISSING' as const,
        contentType: null,
        data: null,
        width: null,
        height: null,
        byteSize: null,
        etag: null,
        fetchedAt: new Date(this.now()),
      };
      await this.prisma.fluidProductImage.upsert({
        where: { source_productId: { source, productId } },
        create: { source, productId, ...fields },
        update: fields,
        select: { id: true },
      });
      return null;
    }
  }

  private classify(error: unknown): {
    kind: 'definitive' | 'transient';
    reason: string;
    status?: number;
  } | null {
    if (error instanceof DownloadError)
      return { kind: error.kind, reason: error.reason, status: error.status };
    return null;
  }

  /**
   * `og:image` de la página de producto de IADA, validada como URL de imagen. La página se pide
   * con la misma descarga segura que las imágenes (DNS público, redirecciones solo dentro de su
   * host, como `/product/x/` → `/en/product/x/`, tope de 2 MB, sin compresión); su host es el de
   * `FLUIDS_IADA_SITE_URL`.
   */
  private async resolveIadaImage(slug: string): Promise<string> {
    const site = iadaSite();
    if (!site || !IADA_SLUG.test(slug))
      throw new DownloadError('transient', 'config');
    const page = await downloadLimited(
      `${site.base}/product/${slug}/`,
      {
        allowedHosts: [site.host],
        maxBytes: IADA_PAGE_MAX_BYTES,
        timeoutMs: FLUIDS_LIMITS.TIMEOUT_MS,
        userAgent: fluidsUserAgent(),
        accept: 'text/html',
      },
      this.deps,
    );
    const content = parse(page.body.toString('utf8'))
      .querySelector('meta[property="og:image"]')
      ?.getAttribute('content');
    const url = safeImageUrl(content);
    if (!url) throw new DownloadError('definitive', 'no-og-image');
    return url;
  }
}
