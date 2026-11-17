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

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

/** Google Gemini (plan gratuito de AI Studio). */
export class GeminiProvider implements AiEstimatorProvider {
  readonly name = 'GEMINI';

  async estimate(input: AiEstimateInput, config: AiProviderConfig): Promise<AiJobEstimate[]> {
    if (!config.apiKey) throw new AiProviderError('Falta la clave de API de Gemini', 'CONFIG');
    const model = encodeURIComponent(config.model.replace(/^models\//, ''));
    const response = await fetchWithTimeout(
      `${GEMINI_URL}/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: buildUserPrompt(input) }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
      },
      config.timeoutMs ?? 20_000,
    );
    const body = await response.text();
    if (!response.ok) throw errorForStatus(response.status, body);

    let text = '';
    try {
      const data = JSON.parse(body) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
      };
      text = (data.candidates?.[0]?.content?.parts ?? [])
        .filter((part) => !part.thought)
        .map((part) => part.text ?? '')
        .join('');
    } catch {
      throw new AiProviderError('Respuesta de Gemini no válida', 'BAD_RESPONSE');
    }
    return parseAiJobs(text, input.jobs.map((job) => job.id));
  }
}
