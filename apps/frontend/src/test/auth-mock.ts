/** Usuario de prueba para los tests que montan formularios con borrador (`useFormDraft` usa `useAuth`). */
export const TEST_USER = { userId: 'u1', tenantId: 't1', role: 'ADMIN' as const }

/** Para `vi.mock('@/features/auth/model/auth-store', async () => (await import('@/test/auth-mock')).authStoreMock())`. */
export function authStoreMock(user: typeof TEST_USER | null = TEST_USER) {
  return { useAuth: () => ({ user, token: 'x', isAuthenticated: Boolean(user), isChecking: false }) }
}
