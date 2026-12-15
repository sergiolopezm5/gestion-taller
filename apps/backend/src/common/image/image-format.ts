export type ImageFormat = 'png' | 'jpeg' | 'webp';

/** Tipo MIME declarado → formato admitido (PNG, JPEG y WebP). */
export const DECLARED_IMAGE_FORMATS: Record<string, ImageFormat> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/webp': 'webp',
};

/** Tipo declarado sin parámetros (`; charset=…`), en minúsculas. */
export function baseMimeType(mimetype: string | undefined): string {
  return (mimetype ?? '').split(';')[0].trim().toLowerCase();
}

const ascii = (buf: Buffer, offset: number, text: string) =>
  buf.length >= offset + text.length &&
  buf.toString('latin1', offset, offset + text.length) === text;

/** Formato según los primeros bytes, o null si no es PNG, JPEG ni WebP. */
export function detectImageFormat(buf: Buffer): ImageFormat | null {
  if (
    buf.length >= 8 &&
    buf
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return 'jpeg';
  if (ascii(buf, 0, 'RIFF') && ascii(buf, 8, 'WEBP')) return 'webp';
  return null;
}
