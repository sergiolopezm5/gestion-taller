import { z } from 'zod'
import '@/shared/forms/zod-es'

/** Límites del acceso (la contraseña, como `LoginDto`; el email, el máximo habitual de una dirección). */
export const LOGIN_EMAIL_MAX = 254
export const LOGIN_PASSWORD_MAX = 128

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Indica tu correo electrónico')
    .max(LOGIN_EMAIL_MAX)
    .refine((value) => value === '' || z.email().safeParse(value).success, 'Email no válido'),
  password: z.string().min(1, 'Indica tu contraseña').max(LOGIN_PASSWORD_MAX),
  rememberMe: z.boolean(),
})

export type LoginValues = z.infer<typeof loginSchema>
