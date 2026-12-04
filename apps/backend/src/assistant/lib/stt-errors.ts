import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  HttpException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { AiErrorKind } from '../../ai/ai.types';
import { MSG_AUDIO_TOO_LARGE, MSG_AUDIO_UNSUPPORTED } from './audio';

/** Mensaje en español de cada fallo de voz a texto (tabla del spec). Nunca lleva el cuerpo del proveedor. */
export const STT_ERROR_MESSAGES: Record<AiErrorKind, string> = {
  AUTH: 'La clave de voz a texto no es válida',
  QUOTA:
    'Se agotó la cuota del proveedor; escribe la orden o inténtalo más tarde',
  TIMEOUT: 'El proveedor tardó demasiado',
  NETWORK: 'No se pudo contactar con el proveedor',
  UNSUPPORTED_AUDIO: MSG_AUDIO_UNSUPPORTED,
  TOO_LARGE: MSG_AUDIO_TOO_LARGE,
  EMPTY: 'No se ha entendido nada; repite o escribe',
  CONFIG:
    'Falta o no es válida la configuración de voz a texto (clave o modelo). Revísala en Ajustes > Asistente',
  UNAVAILABLE:
    'El servicio de voz a texto no está disponible ahora mismo (saturado). Inténtalo en un momento, escribe la orden o cambia de proveedor en Ajustes',
  BAD_RESPONSE: 'El proveedor de voz a texto no devolvió una respuesta válida',
};

/**
 * Código HTTP de cada fallo. La clave inválida o la cuota agotada del proveedor no son un
 * 401 (el cliente cerraría la sesión) ni un 429 (no es el limitador del asistente).
 */
export function sttHttpException(kind: AiErrorKind): HttpException {
  const message = STT_ERROR_MESSAGES[kind];
  switch (kind) {
    case 'AUTH':
      return new BadGatewayException(message);
    case 'QUOTA':
    case 'NETWORK':
    case 'UNAVAILABLE':
      return new ServiceUnavailableException(message);
    case 'TIMEOUT':
      return new GatewayTimeoutException(message);
    case 'UNSUPPORTED_AUDIO':
      return new UnsupportedMediaTypeException(message);
    case 'TOO_LARGE':
      return new PayloadTooLargeException(message);
    case 'EMPTY':
      return new UnprocessableEntityException(message);
    case 'CONFIG':
      return new BadRequestException(message);
    case 'BAD_RESPONSE':
      return new BadGatewayException(message);
  }
}
