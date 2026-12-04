/** Aviso de privacidad del spec (§Proveedores de voz a texto). Se enseña en Ajustes y en el panel. */
export const VOICE_PRIVACY_TEXT =
  'El audio que grabas se envía al proveedor de voz a texto elegido (Groq, Google u OpenAI; con «Navegador», a Google o Apple según el navegador) para convertirlo en texto. La app no guarda el audio. Los planes gratuitos de algunos proveedores pueden usar los datos para mejorar sus modelos. Antes de enviar el texto a la IA, la app quita matrículas, teléfonos y correos y, cuando lo detecta, el nombre del cliente. Si dictas un nombre sin decir «a nombre de» o algo parecido, puede llegar a la IA. Los borradores se borran a los 30 días.'

export const PRIVACY_SEEN_KEY = 'assistant:privacy-seen'

/** `localStorage` puede fallar (modo privado, cuota): nunca debe romper el panel. */
export function readPrivacySeen(): boolean {
  try {
    return window.localStorage.getItem(PRIVACY_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

export function markPrivacySeen(): void {
  try {
    window.localStorage.setItem(PRIVACY_SEEN_KEY, '1')
  } catch {
    // Sin almacenamiento: el enlace seguirá saliendo, sin más.
  }
}
