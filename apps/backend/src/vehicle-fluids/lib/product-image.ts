import { createHash } from 'node:crypto';
import {
  baseMimeType,
  DECLARED_IMAGE_FORMATS,
  detectImageFormat,
} from '../../common/image/image-format';
import { sharp } from '../../common/image/sharp';
import { DownloadError } from '../../common/http/safe-download';
import { FLUIDS_LIMITS } from './fluid-profile.types';

const MIN_SIDE = 64;
const MAX_SOURCE_SIDE = 4096;

export interface ProcessedProductImage {
  data: Buffer;
  width: number;
  height: number;
  byteSize: number;
  /** `"fi-<16 hex del sha256>"`, entre comillas como pide la cabecera `ETag`. */
  etag: string;
}

const reject = () => new DownloadError('definitive', 'image');

/**
 * Valida y reduce la imagen descargada de una fuente. El `Content-Type` declarado y la firma por
 * bytes deben casar (PNG, JPEG o WebP); `metadata()` solo lee la cabecera y fija el formato y los
 * lados (64–4096); la decodificación lleva tope de píxeles y de tiempo. La salida es WebP de
 * 512 px como mucho, sin metadatos. Cualquier fallo es un `DownloadError` definitivo sin el
 * mensaje de libvips.
 */
export async function processProductImage(
  body: Buffer,
  contentType: string,
): Promise<ProcessedProductImage> {
  const declared = DECLARED_IMAGE_FORMATS[baseMimeType(contentType)];
  if (!declared || detectImageFormat(body) !== declared) throw reject();
  try {
    const meta = await sharp(body, {
      limitInputPixels: false,
      pages: 1,
    }).metadata();
    const { width, height } = meta;
    if (
      meta.format !== declared ||
      !width ||
      !height ||
      width < MIN_SIDE ||
      height < MIN_SIDE ||
      width > MAX_SOURCE_SIDE ||
      height > MAX_SOURCE_SIDE
    )
      throw reject();
    const { data, info } = await sharp(body, {
      limitInputPixels: MAX_SOURCE_SIDE * MAX_SOURCE_SIDE,
      pages: 1,
      sequentialRead: true,
    })
      .timeout({ seconds: 10 })
      .rotate()
      .resize({
        width: FLUIDS_LIMITS.IMAGE_MAX_SIDE,
        height: FLUIDS_LIMITS.IMAGE_MAX_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    return {
      data,
      width: info.width,
      height: info.height,
      byteSize: data.length,
      etag: `"fi-${hash}"`,
    };
  } catch (error) {
    if (error instanceof DownloadError) throw error;
    // libvips avisa del tiempo agotado con `timeout: N% complete`: carga del servidor, no culpa
    // de la imagen, así que no se guarda como MISSING.
    if (/^timeout\b/i.test(error instanceof Error ? error.message : ''))
      throw new DownloadError('transient', 'image-timeout');
    throw reject();
  }
}
