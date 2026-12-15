import {
  BadRequestException,
  HttpException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  baseMimeType,
  DECLARED_IMAGE_FORMATS,
  detectImageFormat,
  ImageFormat,
} from '../../common/image/image-format';
import { sharp, SharpMetadata } from '../../common/image/sharp';

/** Logo subido. Vive solo en el `Buffer` de la petición (multer con memoria). */
export interface UploadedLogo {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export type LogoFormat = ImageFormat;

export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const LOGO_MIN_SIDE = 128;
export const LOGO_MAX_SIDE = 4096;

export const MSG_LOGO_UNSUPPORTED =
  'El logo debe ser una imagen PNG, JPEG o WebP';
export const MSG_LOGO_TOO_LARGE = 'El logo no puede pasar de 2 MB';
export const MSG_LOGO_DIMENSIONS =
  'El logo debe medir entre 128 y 4096 píxeles por lado';
export const MSG_LOGO_UNREADABLE = 'No se ha podido leer la imagen';
export const MSG_LOGO_MISSING = 'Falta el fichero del logo (campo «logo»)';

const DECLARED = DECLARED_IMAGE_FORMATS;

const WHITE = '#FFFFFF';
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };

/**
 * Comprobaciones baratas, sin tocar `sharp`: tamaño, tipo declarado y firma (deben casar).
 * Devuelve el formato esperado, que `readLogoMetadata` contrasta con la cabecera.
 */
export function validateLogoBytes(file: UploadedLogo | undefined): {
  data: Buffer;
  format: LogoFormat;
} {
  if (!file) throw new BadRequestException(MSG_LOGO_MISSING);
  const data = file.buffer;
  if (!data || data.length === 0)
    throw new UnsupportedMediaTypeException(MSG_LOGO_UNSUPPORTED);
  if (data.length > LOGO_MAX_BYTES)
    throw new PayloadTooLargeException(MSG_LOGO_TOO_LARGE);
  const declared = DECLARED[baseMimeType(file.mimetype)];
  if (!declared || detectImageFormat(data) !== declared)
    throw new UnsupportedMediaTypeException(MSG_LOGO_UNSUPPORTED);
  return { data, format: declared };
}

/**
 * Lee solo la cabecera (`metadata()` no decodifica píxeles): formato coherente con la firma y
 * lado entre 128 y 4096. Cualquier fallo de `sharp` es un 422 genérico, sin su mensaje.
 */
export async function readLogoMetadata(
  data: Buffer,
  format: LogoFormat,
): Promise<void> {
  let meta: SharpMetadata;
  try {
    meta = await sharp(data, { limitInputPixels: false, pages: 1 }).metadata();
  } catch {
    throw new UnprocessableEntityException(MSG_LOGO_UNREADABLE);
  }
  if (meta.format !== format)
    throw new UnsupportedMediaTypeException(MSG_LOGO_UNSUPPORTED);
  const { width, height } = meta;
  if (
    !width ||
    !height ||
    width < LOGO_MIN_SIDE ||
    height < LOGO_MIN_SIDE ||
    width > LOGO_MAX_SIDE ||
    height > LOGO_MAX_SIDE
  )
    throw new UnprocessableEntityException(MSG_LOGO_DIMENSIONS);
}

export interface LogoDerivatives {
  logoPng: Buffer;
  icon192Png: Buffer;
  icon512Png: Buffer;
  maskable512Png: Buffer;
  appleTouch180Png: Buffer;
  favicon32Png: Buffer;
}

const PNG_OPTIONS = { compressionLevel: 9 } as const;

/** Icono cuadrado `size`², transparente, con margen del 8 % por lado. */
async function paddedIcon(source: Buffer, size: number): Promise<Buffer> {
  const margin = Math.round(size * 0.08);
  const inner = size - 2 * margin;
  return sharp(source)
    .resize({
      width: inner,
      height: inner,
      fit: 'contain',
      background: TRANSPARENT,
    })
    .extend({
      top: margin,
      bottom: margin,
      left: margin,
      right: margin,
      background: TRANSPARENT,
    })
    .png(PNG_OPTIONS)
    .toBuffer();
}

/** Lienzo blanco opaco `size`² con el logo `contain` en un cuadro centrado de `box`². */
async function flatIcon(
  source: Buffer,
  size: number,
  box: number,
): Promise<Buffer> {
  const inner = await sharp(source)
    .resize({
      width: box,
      height: box,
      fit: 'contain',
      background: TRANSPARENT,
    })
    .png()
    .toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 4, background: WHITE },
  })
    .composite([{ input: inner, gravity: 'center' }])
    .flatten({ background: WHITE })
    .removeAlpha()
    .png(PNG_OPTIONS)
    .toBuffer();
}

/**
 * Re-codifica el logo. Una sola decodificación del original (a ≤ 1024 px, primer fotograma,
 * con tope de píxeles y de tiempo) y de ese intermedio salen todos los derivados. La salida
 * PNG no lleva EXIF, XMP, ICC ni chunks de texto (no se usa `withMetadata`).
 * Cualquier fallo de `sharp` es un 422 genérico: el mensaje de libvips no sale de aquí.
 */
export async function processLogo(data: Buffer): Promise<LogoDerivatives> {
  try {
    const intermediate = await sharp(data, {
      limitInputPixels: LOGO_MAX_SIDE * LOGO_MAX_SIDE,
      pages: 1,
      sequentialRead: true,
    })
      .timeout({ seconds: 10 })
      .rotate()
      .resize({
        width: 1024,
        height: 1024,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png(PNG_OPTIONS)
      .toBuffer();

    const [
      logoPng,
      icon192Png,
      icon512Png,
      maskable512Png,
      appleTouch180Png,
      favicon32Png,
    ] = await Promise.all([
      sharp(intermediate)
        .resize({
          width: 512,
          height: 512,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .png(PNG_OPTIONS)
        .toBuffer(),
      paddedIcon(intermediate, 192),
      paddedIcon(intermediate, 512),
      flatIcon(intermediate, 512, 288),
      flatIcon(intermediate, 180, 148),
      sharp(intermediate)
        .resize({
          width: 32,
          height: 32,
          fit: 'contain',
          background: TRANSPARENT,
        })
        .png(PNG_OPTIONS)
        .toBuffer(),
    ]);
    return {
      logoPng,
      icon192Png,
      icon512Png,
      maskable512Png,
      appleTouch180Png,
      favicon32Png,
    };
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new UnprocessableEntityException(MSG_LOGO_UNREADABLE);
  }
}
