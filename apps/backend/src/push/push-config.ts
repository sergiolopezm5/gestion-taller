import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createECDH } from 'crypto';
import { decodeBase64Url } from './lib/push-keys';

export const VAPID_ENV = {
  publicKey: 'WEB_PUSH_VAPID_PUBLIC_KEY',
  privateKey: 'WEB_PUSH_VAPID_PRIVATE_KEY',
  subject: 'WEB_PUSH_SUBJECT',
} as const;

export interface PushConfigResult {
  enabled: boolean;
  vapidPublicKey: string | null;
  vapidPrivateKey: string | null;
  subject: string | null;
  /** Motivo por el que está desactivado. Solo nombres de variables, nunca valores. */
  problem: string | null;
}

const DISABLED = (problem: string): PushConfigResult => ({
  enabled: false,
  vapidPublicKey: null,
  vapidPrivateKey: null,
  subject: null,
  problem,
});

/**
 * Lee y valida la configuración VAPID (D-257): las tres variables o ninguna; subject `mailto:`
 * o `https://`; clave pública de 65 bytes (0x04) y privada de 32 que forman pareja. Sin valores
 * por defecto. Función pura: no registra nada.
 */
export function readPushConfig(
  env: Record<string, string | undefined>,
): PushConfigResult {
  const read = (name: string) => (env[name] ?? '').trim();
  const publicKey = read(VAPID_ENV.publicKey);
  const privateKey = read(VAPID_ENV.privateKey);
  const subject = read(VAPID_ENV.subject);

  const missing = Object.values(VAPID_ENV).filter((name) => !read(name));
  if (missing.length === 3)
    return DISABLED('no hay variables de configuración');
  if (missing.length > 0) return DISABLED(`falta ${missing.join(', ')}`);

  if (!/^(mailto:|https:\/\/)\S+$/.test(subject))
    return DISABLED(`${VAPID_ENV.subject} debe empezar por mailto: o https://`);

  const pub = decodeBase64Url(publicKey);
  if (!pub || pub.length !== 65 || pub[0] !== 0x04)
    return DISABLED(`${VAPID_ENV.publicKey} no es una clave válida`);
  const priv = decodeBase64Url(privateKey);
  if (!priv || priv.length !== 32)
    return DISABLED(`${VAPID_ENV.privateKey} no es una clave válida`);

  // Si no son pareja, todo envío daría 403 y se borrarían las suscripciones (D-263).
  try {
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(priv);
    if (!ecdh.getPublicKey().equals(pub))
      return DISABLED('las claves VAPID no son una pareja');
  } catch {
    return DISABLED('las claves VAPID no son válidas');
  }

  return {
    enabled: true,
    vapidPublicKey: publicKey,
    vapidPrivateKey: privateKey,
    subject,
    problem: null,
  };
}

@Injectable()
export class PushConfig {
  private readonly logger = new Logger(PushConfig.name);
  private readonly values: PushConfigResult;

  constructor(config: ConfigService) {
    this.values = readPushConfig({
      [VAPID_ENV.publicKey]: config.get<string>(VAPID_ENV.publicKey),
      [VAPID_ENV.privateKey]: config.get<string>(VAPID_ENV.privateKey),
      [VAPID_ENV.subject]: config.get<string>(VAPID_ENV.subject),
    });
    if (!this.values.enabled)
      this.logger.warn(
        `Avisos push desactivados: ${this.values.problem}. El resto de la app funciona igual.`,
      );
  }

  get enabled(): boolean {
    return this.values.enabled;
  }

  get vapidPublicKey(): string | null {
    return this.values.vapidPublicKey;
  }

  /** Para `web-push`. Nunca se registra ni se devuelve por la API. */
  get vapidDetails(): {
    subject: string;
    publicKey: string;
    privateKey: string;
  } {
    return {
      subject: this.values.subject,
      publicKey: this.values.vapidPublicKey,
      privateKey: this.values.vapidPrivateKey,
    };
  }
}
