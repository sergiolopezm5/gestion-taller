import { HttpException } from '@nestjs/common';

/** Mensajes conocidos de los servicios existentes (en inglés) → texto para el usuario. */
const KNOWN_MESSAGES: Record<string, string> = {
  'Mechanic may only start an assigned labor':
    'Solo puedes fichar en una labor asignada a ti',
  'Closed labor cannot be started': 'Esa labor ya está cerrada',
  'Labor is blocked while waiting for parts':
    'La OT está esperando piezas: no se puede fichar en esa labor',
  'Work order not found': 'La OT ya no existe',
  'Time entry not found': 'El fichaje ya no existe',
  'Entry already stopped': 'Ese fichaje ya estaba parado',
  'Not allowed to stop this entry': 'No puedes parar este fichaje',
  'workOrderServiceId is required': 'Falta elegir el trabajo en el que fichar',
  'Order is invoiced': 'La OT está facturada y no se puede modificar',
  'Work order service not found': 'El trabajo ya no existe en la OT',
  'Mechanic not found': 'El mecánico asignado ya no existe',
  'Not enough stock to add this part':
    'No hay stock suficiente para añadir este material',
  'Inventory item not found': 'El material ya no está en el inventario',
  'quantity must be greater than zero': 'La cantidad debe ser mayor que cero',
  'Service estimated minutes must be greater than 0':
    'Cada trabajo necesita minutos estimados mayores que cero',
  'Service name is required': 'Falta el nombre de un trabajo',
  'Customer not found': 'El cliente del vehículo ya no existe',
  'Vehicle not found': 'El vehículo ya no existe',
  'Vehicle not found for this customer':
    'El vehículo ya no pertenece a ese cliente',
};

export const GENERIC_APPLY_ERROR = 'No se pudo aplicar la acción';

function messageOf(error: HttpException): string {
  const response = error.getResponse();
  if (typeof response === 'string') return response;
  const message = (response as { message?: unknown }).message;
  return Array.isArray(message)
    ? String(message[0] ?? '')
    : String(message ?? '');
}

/**
 * Motivo en español de un fallo al aplicar una acción. Nunca incluye datos del usuario
 * ni detalles internos: mensajes conocidos, mensajes ya en español de las excepciones HTTP,
 * o uno genérico.
 */
export function describeApplyError(error: unknown): string {
  if (!(error instanceof HttpException)) return GENERIC_APPLY_ERROR;
  const message = messageOf(error);
  if (KNOWN_MESSAGES[message]) return KNOWN_MESSAGES[message];
  // Los mensajes en español de nuestros servicios llevan tilde, ñ o signos propios; los demás van al genérico.
  if (
    /[áéíóúñ¿¡]/i.test(message) ||
    /^(La |El |Los |Las |Falta|Faltan |Cada |Indica )/.test(message)
  )
    return message.slice(0, 200);
  return GENERIC_APPLY_ERROR;
}
