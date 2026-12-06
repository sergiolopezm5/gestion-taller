/**
 * Todas las constantes del asistente de voz en un solo sitio.
 * (Límites del limitador en memoria, retención y tamaños máximos.)
 */
export const ASSISTANT_LIMITS = {
  /** Días que vive un borrador desde su creación, en cualquier estado. */
  DRAFT_TTL_DAYS: 30,
  /** Un reclamo de aplicación más viejo que esto se considera abandonado. */
  CLAIM_TTL_MS: 2 * 60 * 1000,
  /** Peticiones por usuario en una ventana deslizante de 60 s. */
  USER_PER_MINUTE: 10,
  /** Búsquedas (`/assistant/lookup/*`) por usuario en 60 s; cupo aparte del de borradores. */
  LOOKUP_PER_MINUTE: 60,
  /** Peticiones por usuario en una ventana deslizante de 24 h. */
  USER_PER_DAY: 200,
  /** Peticiones simultáneas por usuario. */
  USER_IN_FLIGHT: 1,
  /** Peticiones por taller en una ventana deslizante de 24 h. */
  TENANT_PER_DAY: 1000,
  MINUTE_MS: 60 * 1000,
  DAY_MS: 24 * 60 * 60 * 1000,
  MAX_TEXT_LENGTH: 1000,
  MAX_TRANSCRIPT_LENGTH: 2000,
  MAX_REASON_LENGTH: 300,
  MAX_ACTIONS: 10,
  MAX_PAGE_SIZE: 50,
  DEFAULT_PAGE_SIZE: 20,
} as const;

/** Minutos propuestos para un trabajo de cita si la estimación no está disponible. */
export const DEFAULT_JOB_MINUTES = 60;

/** Aviso de una cita con trabajos sin estimación (minutos por defecto); también lo clasifica `assistant-entities`. */
export const DEFAULT_JOB_WARNING =
  'Tiempo por defecto (1 h): la estimación no estaba disponible. Puedes cambiarlo';

/** Token para inyectar un reloj (ms desde epoch) en el limitador; solo se usa en tests. */
export const ASSISTANT_NOW = Symbol('ASSISTANT_NOW');
