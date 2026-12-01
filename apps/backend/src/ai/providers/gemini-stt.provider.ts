import {
  AiProviderConfig,
  AiProviderError,
  SpeechToTextProvider,
  SttAudio,
  SttOptions,
  STT_DEFAULT_MODELS,
} from '../ai.types';
import { errorForStatus, fetchWithTimeout } from '../lib/http';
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
    const response = await fetchWithTimeout(
      geminiEndpoint(config.model || STT_DEFAULT_MODELS.GEMINI),
      {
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
      config.timeoutMs ?? 20_000,
    );
    const body = await response.text();
    if (!response.ok)
      throw errorForStatus(response.status, body, { badRequestIsAudio: true });
    const text = geminiText(body).trim();
    if (!text)
      throw new AiProviderError('No se ha entendido el audio', 'EMPTY');
    return { text };
  }
}
