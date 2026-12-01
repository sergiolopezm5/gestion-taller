import {
  AiProviderConfig,
  AiProviderError,
  LlmProvider,
  LlmRequest,
} from '../ai.types';
import { errorForStatus, fetchWithTimeout } from '../lib/http';

/** Cualquier API compatible con OpenAI (Groq, OpenRouter…), muchas con plan gratuito. */
export class OpenAiCompatibleProvider implements LlmProvider {
  readonly name = 'OPENAI_COMPATIBLE';

  async completeJson(
    request: LlmRequest,
    config: AiProviderConfig,
  ): Promise<string> {
    if (!config.apiKey)
      throw new AiProviderError('Falta la clave de API', 'CONFIG');
    if (!config.baseUrl)
      throw new AiProviderError('Falta la URL del proveedor', 'CONFIG');
    const payload: Record<string, unknown> = {
      model: config.model,
      temperature: request.temperature ?? 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.user },
      ],
    };
    if (request.maxOutputTokens) payload.max_tokens = request.maxOutputTokens;
    const response = await fetchWithTimeout(
      `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(payload),
      },
      config.timeoutMs ?? 20_000,
    );
    const body = await response.text();
    if (!response.ok) throw errorForStatus(response.status, body);
    try {
      const data = JSON.parse(body) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content ?? '';
    } catch {
      throw new AiProviderError(
        'Respuesta del proveedor no válida',
        'BAD_RESPONSE',
      );
    }
  }
}
