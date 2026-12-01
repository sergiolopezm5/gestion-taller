import {
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  AUDIO_MAX_BYTES,
  MSG_AUDIO_TOO_LARGE,
  MSG_AUDIO_UNSUPPORTED,
  buildSilentWav,
  detectAudioFormat,
  validateAudio,
} from './audio';

const pad = (head: number[], offset = 0, size = 64) => {
  const buf = Buffer.alloc(size);
  Buffer.from(head).copy(buf, offset);
  return buf;
};
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

const WEBM = pad([0x1a, 0x45, 0xdf, 0xa3]);
const MP4 = pad(ascii('ftypisom'), 4);
const OGG = pad(ascii('OggS'));
const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(40),
]);
const MP3_ID3 = pad(ascii('ID3'));
const MP3_SYNC = pad([0xff, 0xfb]);

const file = (buffer: Buffer, mimetype: string) => ({
  buffer,
  mimetype,
  size: buffer.length,
});

describe('detectAudioFormat', () => {
  it.each([
    ['webm', WEBM],
    ['mp4', MP4],
    ['ogg', OGG],
    ['wav', WAV],
    ['mpeg', MP3_ID3],
    ['mpeg', MP3_SYNC],
  ])('reconoce %s por sus primeros bytes', (format, buffer) => {
    expect(detectAudioFormat(buffer)).toBe(format);
  });

  it('no reconoce texto, RIFF sin WAVE ni un buffer vacío o corto', () => {
    expect(detectAudioFormat(Buffer.from('hola, esto es un txt'))).toBeNull();
    expect(detectAudioFormat(pad(ascii('RIFF')))).toBeNull();
    expect(detectAudioFormat(Buffer.alloc(0))).toBeNull();
    expect(detectAudioFormat(Buffer.from([0xff]))).toBeNull();
    expect(detectAudioFormat(pad([0xff, 0x10]))).toBeNull();
  });
});

describe('validateAudio', () => {
  it.each([
    ['audio/webm', WEBM],
    ['audio/webm;codecs=opus', WEBM],
    ['Audio/WebM; codecs=opus', WEBM],
    ['audio/mp4', MP4],
    ['audio/m4a', MP4],
    ['audio/x-m4a', MP4],
    ['audio/ogg', OGG],
    ['audio/ogg;codecs=opus', OGG],
    ['audio/wav', WAV],
    ['audio/x-wav', WAV],
    ['audio/mpeg', MP3_ID3],
    ['audio/mpeg', MP3_SYNC],
  ])('acepta %s con su firma', (mime, buffer) => {
    const out = validateAudio(file(buffer, mime));
    expect(out.data).toBe(buffer);
    expect(out.mimeType).toBe(mime.split(';')[0].trim().toLowerCase());
  });

  const unsupported = (f: ReturnType<typeof file>) => {
    try {
      validateAudio(f);
    } catch (error) {
      expect(error).toBeInstanceOf(UnsupportedMediaTypeException);
      expect((error as UnsupportedMediaTypeException).message).toBe(
        MSG_AUDIO_UNSUPPORTED,
      );
      return;
    }
    throw new Error('debía lanzar 415');
  };

  it('415 si el tipo declarado no casa con la firma', () => {
    unsupported(file(OGG, 'audio/webm'));
    unsupported(file(WEBM, 'audio/mp4'));
    unsupported(file(MP4, 'audio/wav'));
  });

  it('415 con un polyglot: RIFF/WAVE declarado como webm (y al revés)', () => {
    unsupported(file(WAV, 'audio/webm'));
    unsupported(file(WEBM, 'audio/wav'));
  });

  it('415 con un tipo fuera de la lista aunque la firma sea de audio', () => {
    unsupported(file(WEBM, 'video/webm'));
    unsupported(file(WAV, 'audio/flac'));
    unsupported(file(WAV, 'application/octet-stream'));
    unsupported(file(WAV, ''));
  });

  it('415 con un fichero de texto con tipo de audio y con un fichero vacío', () => {
    unsupported(file(Buffer.from('no soy audio'), 'audio/webm'));
    unsupported(file(Buffer.alloc(0), 'audio/webm'));
  });

  it('413 con más de 2 MB, antes de mirar el tipo', () => {
    const big = Buffer.concat([WEBM, Buffer.alloc(AUDIO_MAX_BYTES)]);
    expect(() => validateAudio(file(big, 'audio/webm'))).toThrow(
      PayloadTooLargeException,
    );
    expect(() => validateAudio(file(big, 'text/plain'))).toThrow(
      MSG_AUDIO_TOO_LARGE,
    );
  });

  it('exactamente 2 MB se admite', () => {
    const edge = Buffer.concat([WEBM, Buffer.alloc(AUDIO_MAX_BYTES - 64)]);
    expect(edge.length).toBe(AUDIO_MAX_BYTES);
    expect(() => validateAudio(file(edge, 'audio/webm'))).not.toThrow();
  });
});

describe('buildSilentWav', () => {
  it('1 s de silencio PCM 16 kHz mono 16 bits: cabecera RIFF/WAVE y 32.044 bytes', () => {
    const wav = buildSilentWav(1);
    expect(wav.length).toBe(32_044);
    expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(4)).toBe(32_036);
    expect(wav.toString('latin1', 8, 12)).toBe('WAVE');
    expect(wav.toString('latin1', 12, 16)).toBe('fmt ');
    expect(wav.readUInt16LE(20)).toBe(1); // PCM
    expect(wav.readUInt16LE(22)).toBe(1); // mono
    expect(wav.readUInt32LE(24)).toBe(16_000);
    expect(wav.readUInt32LE(28)).toBe(32_000);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.toString('latin1', 36, 40)).toBe('data');
    expect(wav.readUInt32LE(40)).toBe(32_000);
    expect(wav.subarray(44).every((b) => b === 0)).toBe(true);
    expect(detectAudioFormat(wav)).toBe('wav');
  });
});
