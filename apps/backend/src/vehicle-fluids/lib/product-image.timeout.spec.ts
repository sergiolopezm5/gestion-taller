import { DownloadError } from '../../common/http/safe-download';
import { processProductImage } from './product-image';

// Sharp simulado: la cabecera se lee bien y la decodificación agota el tiempo de libvips.
let failure: Error;
jest.mock('../../common/image/sharp', () => ({
  sharp: jest.fn((_input: unknown, options: { limitInputPixels: unknown }) => {
    if (options.limitInputPixels === false)
      return {
        metadata: async () => ({ format: 'png', width: 800, height: 600 }),
      };
    const chain: Record<string, unknown> = {};
    for (const m of ['timeout', 'rotate', 'resize', 'webp'])
      chain[m] = () => chain;
    chain.toBuffer = async () => {
      throw failure;
    };
    return chain;
  }),
}));

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);

describe('processProductImage: errores de libvips', () => {
  it('el timeout de sharp es transitorio (sin fila MISSING)', async () => {
    failure = new Error('timeout: 12% complete');
    await expect(processProductImage(PNG, 'image/png')).rejects.toMatchObject({
      kind: 'transient',
      reason: 'image-timeout',
    });
  });

  it('cualquier otro fallo de sharp es definitivo y sin su mensaje', async () => {
    failure = new Error('VipsJpeg: Premature end of input file');
    const error = await processProductImage(PNG, 'image/png').catch((e) => e);
    expect(error).toBeInstanceOf(DownloadError);
    expect(error).toMatchObject({ kind: 'definitive', reason: 'image' });
    expect(error.message).not.toContain('Vips');
  });
});
