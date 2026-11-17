import {
  AI_SYSTEM_PROMPT,
  AiEstimateInput,
  AiEstimatorProvider,
  AiJobEstimate,
  AiProviderConfig,
  AiProviderError,
  buildUserPrompt,
  errorForStatus,
  fetchWithTimeout,
  parseAiJobs,
} from './ai-estimator.provider';

/** Cualquier API compatible con OpenAI (Groq, OpenRouter…), muchas con plan gratuito. */
export class OpenAiCompatibleProvider implements AiEstimatorProvider {
  readonly name = 'OPENAI_COMPATIBLE';

  async estimate(input: AiEstimateInput, config: AiProviderConfig): Promise<AiJobEstimate[]> {
    if (!config.apiKey) throw new AiProviderError('Falta la clave de API', 'CONFIG');
    if (!config.baseUrl) throw new AiProviderError('Falta la URL del proveedor', 'CONFIG');
    const response = await fetchWithTimeout(
      `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify({
          model: config.model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: AI_SYSTEM_PROMPT },
            { role: 'user', content: buildUserPrompt(input) },
          ],
        }),
      },
      config.timeoutMs ?? 20_000,
    );
    const body = await response.text();
    if (!response.ok) throw errorForStatus(response.status, body);

    let text = '';
    try {
      const data = JSON.parse(body) as { choices?: Array<{ message?: { content?: string } }> };
      text = data.choices?.[0]?.message?.content ?? '';
    } catch {
      throw new AiProviderError('Respuesta del proveedor no válida', 'BAD_RESPONSE');
    }
    return parseAiJobs(text, input.jobs.map((job) => job.id));
  }
}
