import { EnvError, loadEnv } from './env';

const valid = () => ({
  DATABASE_URL: 'postgresql://u:p@db:5432/platform',
  TEAM_TOTP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  TEAM_SESSION_SECRET: 'a'.repeat(32),
});

describe('loadEnv', () => {
  it('acepta un entorno válido con defaults solo para PORT y HOST', () => {
    const env = loadEnv(valid());
    expect(env.port).toBe(3000);
    expect(env.host).toBe('0.0.0.0');
    expect(env.totpEncryptionKey).toHaveLength(32);
  });

  it.each(['DATABASE_URL', 'TEAM_TOTP_ENCRYPTION_KEY', 'TEAM_SESSION_SECRET'])(
    'falla si falta %s',
    (name) => {
      const source = valid();
      delete source[name];
      expect(() => loadEnv(source)).toThrow(EnvError);
    },
  );

  it.each(['DATABASE_URL', 'TEAM_TOTP_ENCRYPTION_KEY', 'TEAM_SESSION_SECRET'])(
    'rechaza el marcador CAMBIAR_ en %s',
    (name) => {
      expect(() => loadEnv({ ...valid(), [name]: 'CAMBIAR_valor' })).toThrow(
        EnvError,
      );
    },
  );

  it('valida longitud de la clave y del secreto', () => {
    expect(() =>
      loadEnv({
        ...valid(),
        TEAM_TOTP_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64'),
      }),
    ).toThrow(EnvError);
    expect(() =>
      loadEnv({ ...valid(), TEAM_TOTP_ENCRYPTION_KEY: 'no es base64!' }),
    ).toThrow(EnvError);
    expect(() => loadEnv({ ...valid(), TEAM_SESSION_SECRET: 'corto' })).toThrow(
      EnvError,
    );
    expect(() => loadEnv({ ...valid(), DATABASE_URL: 'mysql://x' })).toThrow(
      EnvError,
    );
    expect(() => loadEnv({ ...valid(), PORT: 'abc' })).toThrow(EnvError);
  });
});
