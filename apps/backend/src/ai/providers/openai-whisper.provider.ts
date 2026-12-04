import {
  AiProviderConfig,
  AiProviderError,
  SpeechToTextProvider,
  SttAudio,
  SttOptions,
  STT_DEFAULT_MODELS,
} from '../ai.types';
import { requestAi } from '../lib/http';

export const GROQ_STT_URL =
  'https://api.groq.com/openai/v1/audio/transcriptions';
export const OPENAI_STT_URL = 'https://api.openai.com/v1/audio/transcriptions';

const EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
};

function extensionFor(mimeType: string) {
  return EXTENSIONS[mimeType.split(';')[0].trim().toLowerCase()] ?? 'webm';
}

/** Endpoint /audio/transcriptions de OpenAI y Groq: misma forma, URL fija distinta. */
abstract class WhisperStyleProvider implements SpeechToTextProvider {
  abstract readonly name: string;
  protected abstract readonly url: string;
  protected abstract readonly defaultModel: string;

  async transcribe(
    audio: SttAudio,
    options: SttOptions,
    config: AiProviderConfig,
  ): Promise<{ text: string }> {
    if (!config.apiKey)
      throw new AiProviderError('Falta la clave de API', 'CONFIG');
    const buildForm = () => {
      const form = new FormData();
      form.append(
        'file',
        new Blob([new Uint8Array(audio.data)], { type: audio.mimeType }),
        `audio.${extensionFor(audio.mimeType)}`,
      );
      form.append('model', config.model || this.defaultModel);
      form.append('language', options.language);
      form.append('temperature', '0');
      form.append('response_format', 'json');
      if (options.vocabularyHint) form.append('prompt', options.vocabularyHint);
      return form;
    };

    return requestAi({
      url: this.url,
      label: this.name,
      // El FormData se rehace en cada intento.
      init: () => ({
        method: 'POST',
        headers: { Authorization: `Bearer ${config.apiKey}` },
        body: buildForm(),
      }),
      timeoutMs: config.timeoutMs,
      maxAttempts: config.maxAttempts,
      budgetMs: config.budgetMs,
      errorOptions: { badRequestIsAudio: true },
      read: (body) => {
        let text = '';
        try {
          text = String(
            (JSON.parse(body) as { text?: unknown }).text ?? '',
          ).trim();
        } catch {
          throw new AiProviderError(
            'Respuesta de voz a texto no válida',
            'BAD_RESPONSE',
          );
        }
        if (!text)
          throw new AiProviderError('No se ha entendido el audio', 'EMPTY');
        return { text };
      },
    });
  }
}

export class GroqWhisperProvider extends WhisperStyleProvider {
  readonly name = 'GROQ_WHISPER';
  protected readonly url = GROQ_STT_URL;
  protected readonly defaultModel = STT_DEFAULT_MODELS.GROQ_WHISPER;
}

export class OpenAiTranscribeProvider extends WhisperStyleProvider {
  readonly name = 'OPENAI';
  protected readonly url = OPENAI_STT_URL;
  protected readonly defaultModel = STT_DEFAULT_MODELS.OPENAI;
}
