import { PushKind } from '@prisma/client';
import { PushTarget } from './lib/push-kinds';

/**
 * Evento de aviso que dispara un servicio (`PushService.enqueue`). No lleva textos ni URL:
 * los monta el servidor con plantillas fijas por `kind` (D-244, D-260).
 */
export interface PushEvent {
  /** Tenant en el que ocurre. `flush()` descarta los que no coinciden con el de la petición. */
  tenantId: string;
  kind: PushKind;
  recipientUserIds: string[];
  /** Destino del aviso (OT, fecha de la cita, resultado). Opcional. */
  target?: PushTarget;
  /** Avisos que representa este evento (por defecto 1), para agrupar con «N …». */
  count?: number;
}
