/**
 * Límites de los usuarios del taller. Mismos valores que `CreateTenantUserDto` /
 * `UpdateTenantUserDto` (contraseña 8–128, igual que el login; D-387).
 */
export const USER_LIMITS = {
  displayName: 120,
  email: 254,
  passwordMin: 8,
  passwordMax: 128,
  productivityMin: 10,
  productivityMax: 100,
} as const
