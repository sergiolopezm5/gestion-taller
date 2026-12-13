import { JwtService } from '@nestjs/jwt';

export type SessionUserRow = {
  tenantId: string;
  role: string;
  tokenVersion: number;
};

/**
 * Usuarios de sesión para tests HTTP con la `JwtStrategy` real (T-0046): la
 * estrategia busca el usuario del token por PK (`user.findUnique`) y exige que
 * exista, que sea del mismo taller y que la versión de sesión coincida.
 *
 * `sign` firma el token y deja el usuario en la "BD" del test con ese taller y
 * ese rol. `findUnique` solo responde a búsquedas por `id`; por email devuelve
 * `null` (email libre), como hacían los mocks anteriores.
 */
export function createSessionUsers() {
  const rows = new Map<string, SessionUserRow>();

  const findUnique = jest.fn(async (args: { where?: { id?: string } }) => {
    const id = args?.where?.id;
    const row = id === undefined ? undefined : rows.get(id);
    return row ? { id, ...row } : null;
  });

  return {
    findUnique,
    rows,
    sign(
      jwt: JwtService,
      payload: { sub: string; tenantId: string; role: string },
    ): string {
      const current = rows.get(payload.sub);
      const tokenVersion = current?.tokenVersion ?? 0;
      rows.set(payload.sub, {
        tenantId: payload.tenantId,
        role: payload.role,
        tokenVersion,
      });
      return jwt.sign({ ...payload, ver: tokenVersion });
    },
  };
}
