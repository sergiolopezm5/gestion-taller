import { sharp } from '../../common/image/sharp';
import { DownloadError } from '../../common/http/safe-download';
import {
  jpegWithGps,
  pngBomb,
  PDF_AS_PNG,
  solidJpeg,
  solidPng,
  solidWebp,
  SVG,
  pngChunk,
} from '../../settings/testing/logo-fixtures';
import { processProductImage } from './product-image';

const rejected = async (body: Buffer, type: string) => {
  const error = await processProductImage(body, type).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(DownloadError);
  expect(error).toMatchObject({ kind: 'definitive', reason: 'image' });
  // Sin el mensaje de libvips ni nada de la imagen.
  expect((error as Error).message).toBe('Descarga fallida: image');
};

describe('processProductImage', () => {
  it.each([
    ['PNG', () => solidPng(800, 600), 'image/png'],
    ['JPEG', () => solidJpeg(800, 600), 'image/jpeg'],
    ['WebP', () => solidWebp(800, 600), 'image/webp'],
  ])(
    '%s válido: WebP de 512 px como mucho, proporción conservada',
    async (_n, make, type) => {
      const out = await processProductImage(await make(), type);
      const meta = await sharp(out.data).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.width).toBe(512);
      expect(meta.height).toBe(384);
      expect(out).toMatchObject({
        width: 512,
        height: 384,
        byteSize: out.data.length,
      });
    },
  );

  it('no amplía una imagen pequeña y acepta Content-Type con parámetros y mayúsculas', async () => {
    const out = await processProductImage(
      await solidPng(100, 80),
      'Image/PNG; charset=binary',
    );
    expect([out.width, out.height]).toEqual([100, 80]);
  });

  it('la salida no conserva EXIF ni GPS', async () => {
    const input = await jpegWithGps(300, 300);
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const out = await processProductImage(input, 'image/jpeg');
    const meta = await sharp(out.data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(out.data.includes(Buffer.from('SECRETO-EXIF'))).toBe(false);
  });

  it('ETag estable para los mismos bytes, con forma "fi-<16 hex>", y distinto si cambia la imagen', async () => {
    const png = await solidPng(200, 200);
    const a = await processProductImage(png, 'image/png');
    const b = await processProductImage(Buffer.from(png), 'image/png');
    expect(a.etag).toMatch(/^"fi-[0-9a-f]{16}"$/);
    expect(b.etag).toBe(a.etag);
    const other = await processProductImage(
      await solidPng(201, 200),
      'image/png',
    );
    expect(other.etag).not.toBe(a.etag);
  });

  it('el Content-Type declarado tiene que casar con la firma', async () => {
    await rejected(await solidPng(200, 200), 'image/jpeg');
    await rejected(await solidJpeg(200, 200), 'image/png');
    await rejected(await solidWebp(200, 200), 'image/png');
  });

  it('tipos no admitidos o ausentes', async () => {
    const png = await solidPng(200, 200);
    await rejected(png, 'image/gif');
    await rejected(png, 'image/svg+xml');
    await rejected(png, 'text/html');
    await rejected(png, '');
  });

  it('SVG, HTML y PDF disfrazados de image/png', async () => {
    await rejected(SVG, 'image/png');
    await rejected(
      Buffer.from('<html><script>alert(1)</script></html>'),
      'image/png',
    );
    await rejected(PDF_AS_PNG, 'image/png');
  });

  it('GIF (con su tipo o disfrazado)', async () => {
    const gif = Buffer.concat([
      Buffer.from('GIF89a'),
      Buffer.from([0x80, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 0x3b]),
    ]);
    await rejected(gif, 'image/gif');
    await rejected(gif, 'image/png');
    await rejected(gif, 'image/webp');
  });

  it('demasiado grande (> 4096 de lado) o demasiado pequeña (< 64)', async () => {
    await rejected(await solidPng(4100, 100), 'image/png');
    await rejected(await solidPng(100, 4100), 'image/png');
    await rejected(await solidPng(63, 200), 'image/png');
    await rejected(await solidPng(200, 63), 'image/png');
    await rejected(await solidPng(1, 1), 'image/png');
    // En el límite exacto sí pasa.
    await expect(
      processProductImage(await solidPng(64, 64), 'image/png'),
    ).resolves.toMatchObject({ width: 64 });
  });

  it('bomba de descompresión (cabecera de 20000x20000)', async () => {
    await rejected(pngBomb(), 'image/png');
  });

  it('imagen corrupta: firma PNG con basura, vacía, truncada', async () => {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await rejected(
      Buffer.concat([sig, Buffer.from('basura basura basura')]),
      'image/png',
    );
    await rejected(Buffer.alloc(0), 'image/png');
    const png = await solidPng(300, 300);
    await rejected(png.subarray(0, 40), 'image/png');
    await rejected(
      Buffer.concat([sig, pngChunk('IHDR', Buffer.alloc(13))]),
      'image/png',
    );
  });
});
