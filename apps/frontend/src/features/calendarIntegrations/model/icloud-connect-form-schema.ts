import { z } from 'zod'
import { ICLOUD_LIMITS } from '@/features/calendarIntegrations/model/limits'
import '@/shared/forms/zod-es'

/**
 * Conexión con iCloud (`ConnectIcloudDto`). La contraseña de app es un secreto: no se precarga,
 * no se recorta y se vacía al conectar.
 */
export const icloudConnectFormSchema = z.object({
  username: z.string().trim().min(1, 'Obligatorio').max(ICLOUD_LIMITS.username).email('Email no válido'),
  password: z
    .string()
    .min(1, 'Obligatorio')
    .min(ICLOUD_LIMITS.appPasswordMin, `Mínimo ${ICLOUD_LIMITS.appPasswordMin} caracteres`)
    .max(ICLOUD_LIMITS.appPasswordMax),
})

export type IcloudConnectFormValues = z.infer<typeof icloudConnectFormSchema>

/** Rutas del DTO → campos del formulario. */
export const ICLOUD_SERVER_FIELDS: Record<string, string | null> = {
  username: 'username',
  appSpecificPassword: 'password',
}
