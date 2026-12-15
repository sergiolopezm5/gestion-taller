import { sharp } from '../../common/image/sharp';

/** Fixtures de imagen generados en memoria (sin ficheros en el repo). */

const crcTable = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Chunk PNG con su CRC. */
export function pngChunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

/** Ruido determinista (no comprime bien: sirve para forzar ficheros grandes o truncables). */
function noise(length: number): Buffer {
  const out = Buffer.alloc(length);
  let seed = 12345;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    out[i] = seed & 0xff;
  }
  return out;
}

export const RED = { r: 200, g: 30, b: 30 };

export function solidPng(
  width: number,
  height: number,
  alpha = 1,
): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { ...RED, alpha } },
  })
    .png()
    .toBuffer();
}

export function solidJpeg(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: RED },
  })
    .jpeg()
    .toBuffer();
}

export function solidWebp(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: RED },
  })
    .webp()
    .toBuffer();
}

/** PNG de ruido: ocupa mucho y se puede truncar con sentido. */
export function noisyPng(width: number, height: number): Promise<Buffer> {
  return sharp(noise(width * height * 3), {
    raw: { width, height, channels: 3 },
  })
    .png({ compressionLevel: 0 })
    .toBuffer();
}

/** Cabecera PNG válida que dice 20000×20000 con datos mínimos: la «bomba» de descompresión. */
export function pngBomb(width = 20000, height = 20000): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // profundidad
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk(
      'IDAT',
      Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01]),
    ),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Inserta un chunk `tEXt` justo después de IHDR. */
export function withTextChunk(
  png: Buffer,
  keyword: string,
  text: string,
): Buffer {
  const at = 8 + 12 + 13; // firma + IHDR (longitud, tipo, 13 de datos y CRC)
  const chunk = pngChunk('tEXt', Buffer.from(`${keyword}\0${text}`, 'latin1'));
  return Buffer.concat([png.subarray(0, at), chunk, png.subarray(at)]);
}

export function jpegWithGps(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: RED } })
    .jpeg()
    .withExif({
      IFD0: { Copyright: 'SECRETO-EXIF', ImageDescription: 'SECRETO-EXIF' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '40/1 25/1 0/1' },
    })
    .toBuffer();
}

export function pngWithIcc(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: RED } })
    .png()
    .withIccProfile('p3')
    .toBuffer();
}

/** Un fichero `.png` que en realidad es un PDF. */
export const PDF_AS_PNG = Buffer.from(
  '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF',
);

export const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200"/></svg>',
);
