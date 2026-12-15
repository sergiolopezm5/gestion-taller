import {
  BadRequestException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { sharp } from '../../common/image/sharp';
import {
  LOGO_MAX_BYTES,
  MSG_LOGO_DIMENSIONS,
  MSG_LOGO_MISSING,
  MSG_LOGO_TOO_LARGE,
  MSG_LOGO_UNREADABLE,
  MSG_LOGO_UNSUPPORTED,
  processLogo,
  readLogoMetadata,
  UploadedLogo,
  validateLogoBytes,
} from './logo';
import {
  jpegWithGps,
  noisyPng,
  PDF_AS_PNG,
  pngBomb,
  pngWithIcc,
  solidJpeg,
  solidPng,
  solidWebp,
  SVG,
  withTextChunk,
} from '../testing/logo-fixtures';

const file = (buffer: Buffer, mimetype: string): UploadedLogo => ({
  buffer,
  mimetype,
  size: buffer.length,
});

/** Validación completa como la hace el servicio: bytes y luego cabecera. */
async function validate(buffer: Buffer, mimetype: string) {
  const { data, format } = validateLogoBytes(file(buffer, mimetype));
  await readLogoMetadata(data, format);
}

describe('validación del logo (antes de decodificar)', () => {
  it('acepta PNG, JPEG y WebP válidos', async () => {
    await expect(
      validate(await solidPng(256, 256), 'image/png'),
    ).resolves.toBeUndefined();
    await expect(
      validate(await solidJpeg(256, 256), 'image/jpeg'),
    ).resolves.toBeUndefined();
    await expect(
      validate(await solidWebp(256, 256), 'image/webp'),
    ).resolves.toBeUndefined();
  });

  it('acepta el tipo con parámetros y en mayúsculas', async () => {
    await expect(
      validate(await solidPng(256, 256), 'IMAGE/PNG; charset=binary'),
    ).resolves.toBeUndefined();
  });

  it('SVG → 415', () => {
    expect(() => validateLogoBytes(file(SVG, 'image/svg+xml'))).toThrow(
      new UnsupportedMediaTypeException(MSG_LOGO_UNSUPPORTED),
    );
    expect(() => validateLogoBytes(file(SVG, 'image/png'))).toThrow(
      UnsupportedMediaTypeException,
    );
  });

  it('un PDF renombrado a .png con image/png → 415', () => {
    expect(() => validateLogoBytes(file(PDF_AS_PNG, 'image/png'))).toThrow(
      UnsupportedMediaTypeException,
    );
  });

  it('un PNG declarado como image/jpeg → 415 (y al revés)', async () => {
    expect(() =>
      validateLogoBytes(file(Buffer.from(Buffer.alloc(0)), 'image/jpeg')),
    ).toThrow(UnsupportedMediaTypeException);
    expect(() =>
      validateLogoBytes(
        file(
          Buffer.concat([
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            Buffer.alloc(20),
          ]),
          'image/jpeg',
        ),
      ),
    ).toThrow(UnsupportedMediaTypeException);
    const jpeg = await solidJpeg(200, 200);
    expect(() => validateLogoBytes(file(jpeg, 'image/png'))).toThrow(
      UnsupportedMediaTypeException,
    );
  });

  it('otros tipos (gif, tiff, octet-stream, sin tipo) → 415', async () => {
    const gif = await sharp({
      create: { width: 200, height: 200, channels: 3, background: '#fff' },
    })
      .gif()
      .toBuffer();
    expect(() => validateLogoBytes(file(gif, 'image/gif'))).toThrow(
      UnsupportedMediaTypeException,
    );
    const png = await solidPng(200, 200);
    expect(() =>
      validateLogoBytes(file(png, 'application/octet-stream')),
    ).toThrow(UnsupportedMediaTypeException);
    expect(() => validateLogoBytes(file(png, ''))).toThrow(
      UnsupportedMediaTypeException,
    );
  });

  it('sin fichero → 400; vacío → 415', () => {
    expect(() => validateLogoBytes(undefined)).toThrow(
      new BadRequestException(MSG_LOGO_MISSING),
    );
    expect(() => validateLogoBytes(file(Buffer.alloc(0), 'image/png'))).toThrow(
      UnsupportedMediaTypeException,
    );
  });

  it('2 MB exactos pasan el tamaño; 2 MB + 1 byte → 413', async () => {
    const png = await solidPng(200, 200);
    const exact = Buffer.concat([
      png,
      Buffer.alloc(LOGO_MAX_BYTES - png.length),
    ]);
    expect(exact.length).toBe(LOGO_MAX_BYTES);
    expect(() => validateLogoBytes(file(exact, 'image/png'))).not.toThrow();
    const over = Buffer.concat([exact, Buffer.alloc(1)]);
    expect(() => validateLogoBytes(file(over, 'image/png'))).toThrow(
      new PayloadTooLargeException(MSG_LOGO_TOO_LARGE),
    );
  });

  it('100×100 → 422 por tamaño', async () => {
    await expect(
      validate(await solidPng(100, 100), 'image/png'),
    ).rejects.toThrow(new UnprocessableEntityException(MSG_LOGO_DIMENSIONS));
  });

  it('5000×10 → 422 por tamaño', async () => {
    await expect(
      validate(await solidPng(5000, 10), 'image/png'),
    ).rejects.toThrow(new UnprocessableEntityException(MSG_LOGO_DIMENSIONS));
  });

  it('el límite: 128 y 4096 pasan, 127 y 4097 no', async () => {
    await expect(
      validate(await solidPng(128, 128), 'image/png'),
    ).resolves.toBeUndefined();
    await expect(
      validate(await solidPng(4096, 128), 'image/png'),
    ).resolves.toBeUndefined();
    await expect(
      validate(await solidPng(127, 300), 'image/png'),
    ).rejects.toThrow(UnprocessableEntityException);
    await expect(
      validate(await solidPng(4097, 300), 'image/png'),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('bomba de descompresión (PNG de 20000×20000): 422 por la cabecera, sin decodificar', async () => {
    const bomb = pngBomb();
    expect(bomb.length).toBeLessThan(200);
    const before = process.memoryUsage().rss;
    await expect(validate(bomb, 'image/png')).rejects.toThrow(
      new UnprocessableEntityException(MSG_LOGO_DIMENSIONS),
    );
    // No se ha reservado ni de lejos 20000² × 4 = 1,6 GB.
    expect(process.memoryUsage().rss - before).toBeLessThan(200 * 1024 * 1024);
  });

  it('un PNG con la cabecera de otro formato que no coincide con la firma → 415', async () => {
    // Firma WebP (RIFF…WEBP) con cuerpo basura: el tipo casa, la cabecera no se puede leer.
    const fake = Buffer.concat([
      Buffer.from('RIFF', 'latin1'),
      Buffer.from([0x20, 0, 0, 0]),
      Buffer.from('WEBP', 'latin1'),
      Buffer.alloc(40),
    ]);
    await expect(validate(fake, 'image/webp')).rejects.toThrow(
      UnprocessableEntityException,
    );
  });
});

/** Quita los metadatos que no deben sobrevivir a la re-codificación. */
const FORBIDDEN_CHUNKS = ['tEXt', 'iTXt', 'zTXt', 'eXIf', 'iCCP', 'XMP'];

async function expectClean(out: Buffer[]) {
  for (const png of out) {
    for (const name of FORBIDDEN_CHUNKS)
      expect(png.includes(Buffer.from(name, 'latin1'))).toBe(false);
    expect(png.includes(Buffer.from('SECRETO'))).toBe(false);
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe('png');
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
  }
}

const allOf = (d: Awaited<ReturnType<typeof processLogo>>) => [
  d.logoPng,
  d.icon192Png,
  d.icon512Png,
  d.maskable512Png,
  d.appleTouch180Png,
  d.favicon32Png,
];

describe('re-codificación del logo', () => {
  it('los derivados tienen el tamaño exacto', async () => {
    const d = await processLogo(await solidPng(1200, 600));
    const dims = async (png: Buffer) => {
      const m = await sharp(png).metadata();
      return [m.width, m.height];
    };
    expect(await dims(d.logoPng)).toEqual([512, 256]);
    expect(await dims(d.icon192Png)).toEqual([192, 192]);
    expect(await dims(d.icon512Png)).toEqual([512, 512]);
    expect(await dims(d.maskable512Png)).toEqual([512, 512]);
    expect(await dims(d.appleTouch180Png)).toEqual([180, 180]);
    expect(await dims(d.favicon32Png)).toEqual([32, 32]);
  });

  it('un logo pequeño no se amplía en logoPng', async () => {
    const d = await processLogo(await solidPng(300, 200));
    const m = await sharp(d.logoPng).metadata();
    expect([m.width, m.height]).toEqual([300, 200]);
  });

  it('un original de 4096 se reduce a ≤ 512 en logoPng', async () => {
    const d = await processLogo(await solidPng(4096, 2048));
    const m = await sharp(d.logoPng).metadata();
    expect([m.width, m.height]).toEqual([512, 256]);
  });

  it('el maskable y el de Apple son opacos con fondo #FFFFFF y el logo en el centro', async () => {
    const d = await processLogo(await solidPng(400, 400));
    for (const [png, size, box] of [
      [d.maskable512Png, 512, 288],
      [d.appleTouch180Png, 180, 148],
    ] as const) {
      const meta = await sharp(png).metadata();
      expect(meta.hasAlpha).toBe(false);
      const { data, info } = await sharp(png)
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect(info.channels).toBe(3);
      const px = (x: number, y: number) => [
        ...data.subarray((y * size + x) * 3, (y * size + x) * 3 + 3),
      ];
      expect(px(0, 0)).toEqual([255, 255, 255]);
      expect(px(size - 1, size - 1)).toEqual([255, 255, 255]);
      const margin = (size - box) / 2;
      expect(px(margin - 2, size / 2)).toEqual([255, 255, 255]);
      expect(px(size / 2, size / 2)).toEqual([200, 30, 30]);
      expect(px(margin + 2, margin + 2)).toEqual([200, 30, 30]);
    }
  });

  it('el maskable de un logo transparente sigue siendo opaco (blanco)', async () => {
    const d = await processLogo(await solidPng(300, 300, 0));
    const { data } = await sharp(d.maskable512Png)
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([...data.subarray(0, 3)]).toEqual([255, 255, 255]);
    const mid = (256 * 512 + 256) * 3;
    expect([...data.subarray(mid, mid + 3)]).toEqual([255, 255, 255]);
  });

  it('los iconos any conservan la transparencia y el margen del 8 %', async () => {
    const d = await processLogo(await solidPng(400, 400));
    const { data, info } = await sharp(d.icon512Png)
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    const alpha = (x: number, y: number) => data[(y * 512 + x) * 4 + 3];
    expect(alpha(0, 0)).toBe(0);
    expect(alpha(40, 256)).toBe(0); // 8 % de 512 = 41
    expect(alpha(256, 256)).toBe(255);
  });

  it('EXIF con GPS (JPEG) no sobrevive en ningún derivado', async () => {
    const original = await jpegWithGps(300, 300);
    expect((await sharp(original).metadata()).exif).toBeDefined();
    await expectClean(allOf(await processLogo(original)));
  });

  it('ICC (PNG) y chunks tEXt no sobreviven en ningún derivado', async () => {
    const withIcc = await pngWithIcc(300, 300);
    expect((await sharp(withIcc).metadata()).icc).toBeDefined();
    await expectClean(allOf(await processLogo(withIcc)));

    const withText = withTextChunk(
      await solidPng(300, 300),
      'Comment',
      'SECRETO-TEXTO',
    );
    expect(withText.includes(Buffer.from('tEXt'))).toBe(true);
    await expectClean(allOf(await processLogo(withText)));
  });

  it('respeta la orientación EXIF', async () => {
    const rotated = await sharp({
      create: { width: 400, height: 200, channels: 3, background: RED_BG },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const d = await processLogo(rotated);
    const m = await sharp(d.logoPng).metadata();
    expect([m.width, m.height]).toEqual([200, 400]);
  });

  it('un WebP animado conserva solo el primer fotograma', async () => {
    const frame = (value: number) => Buffer.alloc(200 * 200 * 4, value);
    const animated = await sharp(Buffer.concat([frame(40), frame(220)]), {
      raw: { width: 200, height: 400, channels: 4, pageHeight: 200 },
    })
      .webp({ loop: 0, delay: [100, 100] })
      .toBuffer();
    expect((await sharp(animated, { pages: -1 }).metadata()).pages).toBe(2);
    const d = await processLogo(animated);
    const m = await sharp(d.logoPng).metadata();
    expect([m.width, m.height]).toEqual([200, 200]);
    expect(m.pages ?? 1).toBe(1);
  });

  it('JPEG Ultra HDR (con mapa de ganancia): se acepta como JPEG normal y el mapa no sobrevive (T-0039, corrige D-273)', async () => {
    // Imagen HDR (scRGB en coma flotante) guardada con mapa de ganancia: JPEG + MPF (ISO 21496-1).
    const w = 256;
    const h = 256;
    const hdr = new Float32Array(w * h * 3);
    for (let i = 0; i < hdr.length; i++) {
      hdr[i] = ((i % 3 === 0 ? 3.5 : 0.4) * ((i / 3) % w)) / w;
    }
    const ultraHdr: Buffer = await (
      sharp(Buffer.from(hdr.buffer), {
        raw: { width: w, height: h, channels: 3 },
      } as any)
        .pipelineColourspace('scrgb' as any)
        .toColourspace('scrgb' as any)
        .jpeg() as any
    )
      .withGainMap()
      .toBuffer();
    expect(ultraHdr.includes(Buffer.from('MPF'))).toBe(true);

    // `uhdrload` sigue bloqueado: lo decodifica `jpegload` y descarta el mapa de ganancia.
    await validate(ultraHdr, 'image/jpeg');
    const d = await processLogo(ultraHdr);
    for (const out of allOf(d)) {
      const m = await sharp(out).metadata();
      expect(m.format).toBe('png');
      expect(m.gainMap).toBeUndefined();
      expect(out.includes(Buffer.from('MPF'))).toBe(false);
    }
    await expectClean(allOf(d));
  });

  it('PNG con la cabecera bien y los datos truncados → 422 «No se ha podido leer la imagen»', async () => {
    const png = await noisyPng(300, 300);
    const truncated = png.subarray(0, Math.floor(png.length / 2));
    await readLogoMetadata(truncated, 'png'); // la cabecera sí se lee
    await expect(processLogo(truncated)).rejects.toThrow(
      new UnprocessableEntityException(MSG_LOGO_UNREADABLE),
    );
  });

  it('GIF y TIFF pasados directamente a processLogo (sin firma) → 422: el cargador está bloqueado', async () => {
    const base = sharp({
      create: { width: 300, height: 300, channels: 3, background: RED_BG },
    });
    const gif = await base.clone().gif().toBuffer();
    const tiff = await base.clone().tiff().toBuffer();
    for (const data of [gif, tiff]) {
      await expect(processLogo(data)).rejects.toThrow(
        new UnprocessableEntityException(MSG_LOGO_UNREADABLE),
      );
    }
  });

  it('datos corruptos en mitad del PNG → 422', async () => {
    const png = Buffer.from(await noisyPng(300, 300));
    for (let i = 200; i < 400; i++) png[i] = 0xff;
    await expect(processLogo(png)).rejects.toThrow(
      UnprocessableEntityException,
    );
  });
});

const RED_BG = { r: 200, g: 30, b: 30 };
