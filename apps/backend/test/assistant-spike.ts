/**
 * Spike opcional del asistente (T-0018b). NO se ejecuta en CI ni forma parte de `pnpm test`.
 *
 *   GROQ_API_KEY=... pnpm exec tsx test/assistant-spike.ts
 *
 * Manda las frases de `src/assistant/testing/phrases.ts` (tokenizadas por el intérprete real) al
 * LLM real y mide latencia y acierto del tipo de acción. Opcionales: GROQ_MODEL, GROQ_BASE_URL.
 * Sin GROQ_API_KEY no hace nada. La clave no se imprime ni se guarda.
 */
import { AI_DEFAULTS } from '../src/ai/ai-settings.service';
import { OpenAiCompatibleProvider } from '../src/ai/providers/openai-compatible.provider';
import { AssistantInterpreterService } from '../src/assistant/assistant-interpreter.service';
import { PHRASES } from '../src/assistant/testing/phrases';

async function main() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.log('Falta GROQ_API_KEY: no se ejecuta el spike.');
    return;
  }
  const config = {
    provider: 'OPENAI_COMPATIBLE',
    apiKey,
    model: process.env.GROQ_MODEL ?? AI_DEFAULTS.OPENAI_COMPATIBLE.model,
    baseUrl: process.env.GROQ_BASE_URL ?? AI_DEFAULTS.OPENAI_COMPATIBLE.baseUrl,
  };
  const llm = new OpenAiCompatibleProvider();
  const interpreter = new AssistantInterpreterService(
    { isVoiceAiAllowed: async () => true } as any,
    { resolve: async () => config, llmFor: () => llm } as any,
  );

  const times: number[] = [];
  let ok = 0;
  for (const phrase of PHRASES.ai) {
    const expected = phrase.expect.map((e) => e.type).join(',');
    const started = Date.now();
    const out = await interpreter.interpret('spike', phrase.text);
    const ms = Date.now() - started;
    times.push(ms);
    const got = out.actions.map((a) => a.type).join(',');
    const hit = got === expected && !out.failed;
    if (hit) ok++;
    console.log(
      `${hit ? 'OK ' : 'MAL'} ${String(ms).padStart(5)} ms  esperado=[${expected}] recibido=[${got}]${out.failed ? ' (fallo del proveedor)' : ''}  ${phrase.text}`,
    );
  }
  times.sort((a, b) => a - b);
  const p = (q: number) =>
    times[Math.min(times.length - 1, Math.floor(q * times.length))];
  console.log(
    `\nAcierto de tipos: ${ok}/${PHRASES.ai.length}. Latencia: mediana ${p(0.5)} ms, p95 ${p(0.95)} ms, máx ${times[times.length - 1]} ms.`,
  );
}

main().catch((error) => {
  console.error(
    'Spike fallido:',
    error instanceof Error ? error.message : 'error',
  );
  process.exit(1);
});
