import * as sharpModule from 'sharp';

/**
 * `sharp` ≥ 0.35 declara `export default` en sus tipos, pero en CommonJS (sin `esModuleInterop`)
 * el módulo en sí es la función. Este envoltorio da el tipo correcto y es el único sitio donde
 * se importa; el resto del código usa `import sharp from './sharp'`.
 */
export const sharp = sharpModule as unknown as typeof sharpModule.default;
export type SharpMetadata = sharpModule.Metadata;
