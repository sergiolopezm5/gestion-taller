import { AsyncLocalStorage } from 'async_hooks';
import { PushEvent } from './push.types';

/** Contexto de una petición HTTP: lo abre `PushFlushInterceptor` (D-260). */
export interface PushRequestContext {
  tenantId: string | undefined;
  /** Quien hace la acción (`request.user.userId`): nunca recibe sus propios avisos. */
  actorUserId: string | undefined;
  events: PushEvent[];
  /** Ya se vació (o se descartó): los eventos tardíos no esperan a un flush que no vendrá. */
  closed: boolean;
  /** El controlador lanzó: tampoco se envía nada que llegue después. */
  failed?: boolean;
}

export const pushContext = new AsyncLocalStorage<PushRequestContext>();
