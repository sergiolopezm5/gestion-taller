import {
  AiProviderConfig,
  AiProviderError,
  LlmProvider,
  LlmRequest,
} from '../ai.types';
import { requestAi } from '../lib/http';

export const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models';

/** Extrae el texto (sin "thoughts") de una respuesta generateContent. */
export function geminiText(body: string): string {
  try {
    const data = JSON.parse(body) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    };
    return (data.candidates?.[0]?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('');
  } catch {
    throw new AiProviderError('Respuesta de Gemini no válida', 'BAD_RESPONSE');
  }
}

export function geminiEndpoint(model: string) {
  return `${GEMINI_URL}/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`;
}

/** Google Gemini (plan gratuito de AI Studio). */
export class GeminiProvider implements LlmProvider {
  readonly name = 'GEMINI';

  async completeJson(
    request: LlmRequest,
    config: AiProviderConfig,
  ): Promise<string> {
    if (!config.apiKey)
      throw new AiProviderError('Falta la clave de API de Gemini', 'CONFIG');
    const generationConfig: Record<string, unknown> = {
      temperature: request.temperature ?? 0.2,
      responseMimeType: 'application/json',
    };
    if (request.maxOutputTokens)
      generationConfig.maxOutputTokens = request.maxOutputTokens;
    return requestAi({
      url: geminiEndpoint(config.model),
      label: this.name,
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.system }] },
          contents: [{ role: 'user', parts: [{ text: request.user }] }],
          generationConfig,
        }),
      },
      timeoutMs: config.timeoutMs,
      maxAttempts: config.maxAttempts,
      budgetMs: config.budgetMs,
      read: geminiText,
    });
  }
}
