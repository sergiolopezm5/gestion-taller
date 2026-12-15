import * as sharpModule from 'sharp';

/**
 * `sharp` ≥ 0.35 declara `export default` en sus tipos, pero en CommonJS (sin `esModuleInterop`)
 * el módulo en sí es la función. Este envoltorio da el tipo correcto y es el único sitio donde
 * se importa; el resto del código lo importa de aquí.
 */
export const sharp = sharpModule as unknown as typeof sharpModule.default;
export type SharpMetadata = sharpModule.Metadata;

/** Sin caché interna de libvips: el proceso sirve a muchos talleres y no debe retener imágenes. */
sharp.cache(false);

/**
 * Lista blanca de cargadores de libvips: solo PNG, JPEG y WebP desde memoria. Así, aunque algo
 * saltara la comprobación de la firma, GIF, TIFF, SVG, PDF, HEIF… no se llegan a decodificar.
 * Es global del proceso y se aplica al cargar este módulo: todo uso de `sharp` (logo, imágenes de
 * fluidos…) debe importarlo de aquí, y quien necesite otro formato tendrá que ampliar la lista.
 */
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
  operation: [
    'VipsForeignLoadPngBuffer',
    'VipsForeignLoadJpegBuffer',
    'VipsForeignLoadWebpBuffer',
  ],
});
