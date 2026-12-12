/** Longitudes máximas del asistente. Mismos valores que los DTO del backend (`assistant.dto.ts`). */
export const ASSISTANT_LIMITS = {
  /** `RejectDraftDto` (`ASSISTANT_LIMITS.MAX_REASON_LENGTH` del backend). */
  MAX_REASON_LENGTH: 300,
  /** `UpdateAssistantSettingsDto.model`. */
  MAX_MODEL_LENGTH: 120,
  /** `UpdateAssistantSettingsDto.apiKey`. */
  MAX_API_KEY_LENGTH: 500,
} as const
