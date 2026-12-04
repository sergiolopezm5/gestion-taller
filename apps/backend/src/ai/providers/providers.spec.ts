import { STT_VOCABULARY_HINT } from '../ai.types';
import { GeminiSttProvider } from './gemini-stt.provider';
import { GeminiProvider } from './gemini.provider';
import { OpenAiCompatibleProvider } from './openai-compatible.provider';
import {
  GroqWhisperProvider,
  OpenAiTranscribeProvider,
} from './openai-whisper.provider';

const reply = (status: number, body: unknown) =>
  Promise.resolve(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
    }),
  );

describe('proveedores de IA', () => {
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => jest.restoreAllMocks());

  const call = () => fetchMock.mock.calls[0] as [string, RequestInit];
  const llmReq = {
    system: 'S',
    user: 'U',
    temperature: 0.2,
    maxOutputTokens: 100,
  };
  const audio = {
    data: Buffer.from('abc'),
    mimeType: 'audio/webm;codecs=opus',
  };

  describe('LLM', () => {
    it('Gemini: URL, cabecera, JSON mime y texto sin thoughts', async () => {
      fetchMock.mockReturnValue(
        reply(200, {
          candidates: [
            {
              content: {
                parts: [{ text: 'x', thought: true }, { text: '{"a":1}' }],
              },
            },
          ],
        }),
      );
      const out = await new GeminiProvider().completeJson(llmReq, {
        apiKey: 'K',
        model: 'models/gemini-x',
      });
      expect(out).toBe('{"a":1}');
      const [url, init] = call();
      expect(url).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent',
      );
      expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
        'K',
      );
      const body = JSON.parse(init.body as string);
      expect(body.generationConfig).toMatchObject({
        responseMimeType: 'application/json',
        temperature: 0.2,
        maxOutputTokens: 100,
      });
      expect(body.systemInstruction.parts[0].text).toBe('S');
    });

    it('OpenAI-compatible: URL, auth, json_object', async () => {
      fetchMock.mockReturnValue(
        reply(200, { choices: [{ message: { content: '{"b":2}' } }] }),
      );
      const out = await new OpenAiCompatibleProvider().completeJson(llmReq, {
        apiKey: 'K',
        model: 'm',
        baseUrl: 'https://api.groq.com/openai/v1/',
      });
      expect(out).toBe('{"b":2}');
      const [url, init] = call();
      expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
      expect((init.headers as Record<string, string>).Authorization).toBe(
        'Bearer K',
      );
      expect(JSON.parse(init.body as string)).toMatchObject({
        response_format: { type: 'json_object' },
        temperature: 0.2,
        max_tokens: 100,
      });
    });

    it('errores sin cuerpo y configuración', async () => {
      fetchMock.mockReturnValue(reply(429, 'CUERPO'));
      await expect(
        new GeminiProvider().completeJson(llmReq, { apiKey: 'K', model: 'm' }),
      ).rejects.toMatchObject({ kind: 'QUOTA' });
      await expect(
        new OpenAiCompatibleProvider().completeJson(llmReq, {
          apiKey: 'K',
          model: 'm',
        }),
      ).rejects.toMatchObject({ kind: 'CONFIG' });
    });
  });

  describe('STT', () => {
    it.each([
      [
        new GroqWhisperProvider(),
        'https://api.groq.com/openai/v1/audio/transcriptions',
        'whisper-large-v3-turbo',
      ],
      [
        new OpenAiTranscribeProvider(),
        'https://api.openai.com/v1/audio/transcriptions',
        'gpt-4o-mini-transcribe',
      ],
    ])('%p: multipart a URL fija', async (provider, expectedUrl, model) => {
      fetchMock.mockReturnValue(reply(200, { text: ' hola taller ' }));
      const out = await provider.transcribe(
        audio,
        { language: 'es', vocabularyHint: STT_VOCABULARY_HINT },
        { apiKey: 'K', model: '', baseUrl: 'https://evil.test' },
      );
      expect(out).toEqual({ text: 'hola taller' });
      const [url, init] = call();
      expect(url).toBe(expectedUrl);
      expect((init.headers as Record<string, string>).Authorization).toBe(
        'Bearer K',
      );
      const form = init.body as FormData;
      expect(form.get('language')).toBe('es');
      expect(form.get('temperature')).toBe('0');
      expect(form.get('prompt')).toBe(STT_VOCABULARY_HINT);
      expect(form.get('model')).toBe(model);
      expect((form.get('file') as File).name).toBe('audio.webm');
    });

    it('Gemini STT: inlineData e instrucción', async () => {
      fetchMock.mockReturnValue(
        reply(200, {
          candidates: [{ content: { parts: [{ text: 'fichar entrada' }] } }],
        }),
      );
      const out = await new GeminiSttProvider().transcribe(
        audio,
        { language: 'es' },
        { apiKey: 'K', model: 'gemini-flash-latest' },
      );
      expect(out).toEqual({ text: 'fichar entrada' });
      const [url, init] = call();
      expect(url).toContain('/gemini-flash-latest:generateContent');
      const parts = JSON.parse(init.body as string).contents[0].parts;
      expect(parts[0].text).toMatch(/Transcribe literalmente en español/);
      expect(parts[1].inlineData).toEqual({
        mimeType: audio.mimeType,
        data: Buffer.from('abc').toString('base64'),
      });
    });

    it('mapea errores y texto vacío', async () => {
      const p = new GroqWhisperProvider();
      const cfg = { apiKey: 'K', model: 'm', maxAttempts: 1 };
      const opts = { language: 'es' as const };
      for (const [status, kind] of [
        [401, 'AUTH'],
        [429, 'QUOTA'],
        [413, 'TOO_LARGE'],
        [415, 'UNSUPPORTED_AUDIO'],
        [400, 'UNSUPPORTED_AUDIO'],
      ] as const) {
        fetchMock.mockReturnValueOnce(reply(status, 'CUERPO-SECRETO'));
        const error = await p.transcribe(audio, opts, cfg).catch((e) => e);
        expect(error.kind).toBe(kind);
        expect(error.message).not.toContain('SECRETO');
      }
      fetchMock.mockReturnValueOnce(reply(200, { text: '  ' }));
      await expect(p.transcribe(audio, opts, cfg)).rejects.toMatchObject({
        kind: 'EMPTY',
      });
      fetchMock.mockReturnValueOnce(reply(200, { candidates: [] }));
      await expect(
        new GeminiSttProvider().transcribe(audio, opts, cfg),
      ).rejects.toMatchObject({ kind: 'EMPTY' });
      fetchMock.mockRejectedValueOnce(new Error('x'));
      await expect(p.transcribe(audio, opts, cfg)).rejects.toMatchObject({
        kind: 'NETWORK',
      });
    });

    it('reintenta un 503 y rehace el FormData en cada intento (Whisper) y en Gemini', async () => {
      jest.useFakeTimers();
      try {
        const cfg = { apiKey: 'K', model: 'm' };
        const opts = { language: 'es' as const };
        fetchMock
          .mockReturnValueOnce(reply(503, 'saturado'))
          .mockReturnValueOnce(reply(200, { text: 'hola' }));
        const pending = new GroqWhisperProvider().transcribe(audio, opts, cfg);
        await jest.advanceTimersByTimeAsync(2000);
        await expect(pending).resolves.toEqual({ text: 'hola' });
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const bodies = fetchMock.mock.calls.map(
          (c) => (c[1] as RequestInit).body,
        );
        expect(bodies[0]).not.toBe(bodies[1]);
        expect((bodies[1] as FormData).get('model')).toBe('m');

        fetchMock.mockClear();
        fetchMock
          .mockReturnValueOnce(reply(503, 'saturado'))
          .mockReturnValueOnce(
            reply(200, {
              candidates: [{ content: { parts: [{ text: 'adiós' }] } }],
            }),
          );
        const gemini = new GeminiSttProvider().transcribe(audio, opts, cfg);
        await jest.advanceTimersByTimeAsync(2000);
        await expect(gemini).resolves.toEqual({ text: 'adiós' });
        expect(fetchMock).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
