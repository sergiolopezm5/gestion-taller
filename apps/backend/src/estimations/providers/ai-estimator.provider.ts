// Compatibilidad: la capa de IA vive en src/ai y la lógica de estimación en estimations/lib.
export { AiProviderError } from '../../ai/ai.types';
export type { AiProviderConfig } from '../../ai/ai.types';
export {
  AI_SYSTEM_PROMPT,
  buildUserPrompt,
  parseAiJobs,
} from '../lib/ai-estimation';
export type { AiEstimateInput, AiJobEstimate } from '../lib/ai-estimation';
export { fetchWithTimeout, errorForStatus } from '../../ai/lib/http';
