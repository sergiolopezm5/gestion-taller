import type { Agent } from 'https';
/** Cliente de `web-push`: se inyecta para que los tests lo simulen sin mockear módulos. */
export const WEB_PUSH_CLIENT = Symbol('WEB_PUSH_CLIENT');

/** Reloj (ms desde epoch) de los limitadores; solo se sustituye en tests. */
export const PUSH_NOW = Symbol('PUSH_NOW');

export interface WebPushClient {
  sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: {
      vapidDetails: { subject: string; publicKey: string; privateKey: string };
      TTL: number;
      urgency: 'very-low' | 'low' | 'normal' | 'high';
      timeout: number;
      topic: string;
      /** Agente propio, sin proxy del entorno (SEC-38, T-0039). */
      agent: Agent;
    },
  ): Promise<{ statusCode: number }>;
}
