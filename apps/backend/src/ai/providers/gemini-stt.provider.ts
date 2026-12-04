import {
  AiProviderConfig,
  AiProviderError,
  SpeechToTextProvider,
  SttAudio,
  SttOptions,
  STT_DEFAULT_MODELS,
} from '../ai.types';
import { requestAi } from '../lib/http';
import { geminiEndpoint, geminiText } from './gemini.provider';

/** Voz a texto con Gemini: el audio va inline y se pide una transcripción literal. */
export class GeminiSttProvider implements SpeechToTextProvider {
  readonly name = 'GEMINI';

  async transcribe(
    audio: SttAudio,
    options: SttOptions,
    config: AiProviderConfig,
  ): Promise<{ text: string }> {
    if (!config.apiKey)
      throw new AiProviderError('Falta la clave de API de Gemini', 'CONFIG');
    const instruction = [
      'Transcribe literalmente en español el audio. Devuelve solo la transcripción, sin comentarios.',
      options.vocabularyHint
        ? `Vocabulario posible: ${options.vocabularyHint}`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    return requestAi({
      url: geminiEndpoint(config.model || STT_DEFAULT_MODELS.GEMINI),
      label: this.name,
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: instruction },
                {
                  inlineData: {
                    mimeType: audio.mimeType,
                    data: audio.data.toString('base64'),
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
      },
      timeoutMs: config.timeoutMs,
      maxAttempts: config.maxAttempts,
      budgetMs: config.budgetMs,
      errorOptions: { badRequestIsAudio: true },
      read: (body) => {
        const text = geminiText(body).trim();
        if (!text)
          throw new AiProviderError('No se ha entendido el audio', 'EMPTY');
        return { text };
      },
    });
  }
}
