import { Injectable } from '@nestjs/common';
import { FixedWindowLimiter, ipLimitKey } from '../settings/lib/rate-limiters';

export const LOGIN_FAILURES_PER_IP = 50;
export const LOGIN_IP_WINDOW_MS = 15 * 60_000;

/**
 * 50 logins fallidos cada 15 min por IP, en memoria (T-0042, SEC-02). El intento se reserva ANTES
 * de comprobar la contraseña (síncrono, así una ráfaga en paralelo no lo esquiva) y se devuelve si
 * el login acierta: los logins correctos no suman, y un taller detrás de un NAT no se bloquea.
 */
@Injectable()
export class LoginIpLimiter extends FixedWindowLimiter {
  limit = LOGIN_FAILURES_PER_IP;
  windowMs = LOGIN_IP_WINDOW_MS;

  /** Reserva un intento; devuelve los segundos de espera si se pasa del límite (0 si no). */
  reserve(ip: string | undefined): number {
    const result = this.hit(ipLimitKey(ip));
    return 'retryAfterSeconds' in result ? result.retryAfterSeconds : 0;
  }

  /** IP → fin del bloqueo ya avisado en el log, para avisar una vez por bloqueo y no por petición. */
  private readonly noticed = new Map<string, number>();

  /** `true` solo la primera vez que se ve bloqueada la IP en esta ventana (para el `logger.warn`). */
  firstBlockNotice(ip: string | undefined, waitSeconds: number): boolean {
    const key = ipLimitKey(ip);
    const now = this.now();
    if ((this.noticed.get(key) ?? 0) > now) return false;
    if (this.noticed.size >= 1000) {
      for (const [k, until] of this.noticed)
        if (until <= now) this.noticed.delete(k);
      if (this.noticed.size >= 1000) this.noticed.clear(); // solo afecta a avisos de log
    }
    this.noticed.set(key, now + waitSeconds * 1000);
    return true;
  }

  /** Devuelve el intento reservado (login correcto). */
  release(ip: string | undefined): void {
    this.refund(ipLimitKey(ip));
  }
}
