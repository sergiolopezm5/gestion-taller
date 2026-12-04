import {
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';

/**
 * Audio de una petición del asistente. Vive solo en el `Buffer` de la petición (multer con
 * memoria): nunca se escribe en disco, en la BD ni en los logs.
 */
export interface UploadedAudio {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export type AudioFormat = 'webm' | 'mp4' | 'ogg' | 'wav' | 'mpeg';

export const AUDIO_MAX_BYTES = 2 * 1024 * 1024;

export const MSG_AUDIO_TOO_LARGE =
  'La grabación es demasiado larga (máx. 60 s)';
export const MSG_AUDIO_UNSUPPORTED =
  'Este navegador graba en un formato que el proveedor no admite';

/** Tipo declarado (sin parámetros como `;codecs=opus`) → formato que debe tener el contenido. */
const DECLARED: Record<string, AudioFormat> = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/m4a': 'mp4',
  'audio/x-m4a': 'mp4',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mpeg': 'mpeg',
};

export function baseMimeType(mimetype: string | undefined): string {
  return (mimetype ?? '').split(';')[0].trim().toLowerCase();
}

const ascii = (buf: Buffer, offset: number, text: string) =>
  buf.length >= offset + text.length &&
  buf.toString('latin1', offset, offset + text.length) === text;

/** Formato según los primeros bytes, o null si no es ninguno de los admitidos. */
export function detectAudioFormat(buf: Buffer): AudioFormat | null {
  if (
    buf.length >= 4 &&
    buf[0] === 0x1a &&
    buf[1] === 0x45 &&
    buf[2] === 0xdf &&
    buf[3] === 0xa3
  )
    return 'webm';
  if (ascii(buf, 4, 'ftyp')) return 'mp4';
  if (ascii(buf, 0, 'OggS')) return 'ogg';
  if (ascii(buf, 0, 'RIFF') && ascii(buf, 8, 'WAVE')) return 'wav';
  if (ascii(buf, 0, 'ID3')) return 'mpeg';
  // Sincronía de trama MPEG: 11 bits a uno (0xFF 0xE?/0xF?).
  if (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
    return 'mpeg';
  return null;
}

/**
 * Comprueba tamaño, tipo declarado y firma de los primeros bytes (deben casar). Devuelve el
 * tipo sin parámetros para enviarlo al proveedor.
 */
export function validateAudio(file: UploadedAudio): {
  data: Buffer;
  mimeType: string;
} {
  const data = file.buffer;
  if (!data || data.length === 0)
    throw new UnsupportedMediaTypeException(MSG_AUDIO_UNSUPPORTED);
  if (data.length > AUDIO_MAX_BYTES)
    throw new PayloadTooLargeException(MSG_AUDIO_TOO_LARGE);
  const mimeType = baseMimeType(file.mimetype);
  const declared = DECLARED[mimeType];
  if (!declared || detectAudioFormat(data) !== declared)
    throw new UnsupportedMediaTypeException(MSG_AUDIO_UNSUPPORTED);
  return { data, mimeType };
}

/** WAV PCM de 16 bits, mono y 16 kHz con silencio, generado en memoria (prueba de la clave). */
export function buildSilentWav(seconds = 1): Buffer {
  const sampleRate = 16_000;
  const dataSize = sampleRate * 2 * seconds;
  const wav = Buffer.alloc(44 + dataSize); // el resto queda a cero: silencio
  wav.write('RIFF', 0, 'latin1');
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8, 'latin1');
  wav.write('fmt ', 12, 'latin1');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'latin1');
  wav.writeUInt32LE(dataSize, 40);
  return wav;
}
