import { freshSigning, testSigningEnv } from '../../test/support/signing';
import { EnvError, loadEnv, loadSigning } from './env';

const valid = () => ({
  DATABASE_URL: 'postgresql://u:p@db:5432/platform',
  TEAM_TOTP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  TEAM_SESSION_SECRET: 'a'.repeat(32),
  PLATFORM_PUBLIC_PORT: '3001',
  ...testSigningEnv(),
});

describe('loadEnv', () => {
  it('acepta un entorno válido con defaults solo para PORT y HOST', () => {
    const env = loadEnv(valid());
    expect(env.port).toBe(3000);
    expect(env.publicPort).toBe(3001);
    expect(loadSigning(valid()).kid).toBe('test-only-1');
    expect(env).not.toHaveProperty('signing');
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

  it.each([
    'PLATFORM_PUBLIC_PORT',
    'PLATFORM_SIGNING_KEY_FILE',
    'PLATFORM_SIGNING_KID',
    'PLATFORM_KEYRING_FILE',
  ])('falla sin %s (no hay valor por defecto)', (name) => {
    const source = valid();
    delete source[name];
    expect(() => loadEnv(source)).toThrow(EnvError);
    expect(() => loadEnv(source)).toThrow(name);
  });

  it('el puerto público debe ser válido y distinto de PORT', () => {
    expect(() => loadEnv({ ...valid(), PLATFORM_PUBLIC_PORT: '0' })).toThrow(
      EnvError,
    );
    expect(() => loadEnv({ ...valid(), PLATFORM_PUBLIC_PORT: 'x' })).toThrow(
      EnvError,
    );
    expect(() =>
      loadEnv({ ...valid(), PORT: '4000', PLATFORM_PUBLIC_PORT: '4000' }),
    ).toThrow(/distinto de PORT/);
  });

  it('rechaza una clave de firma RSA, con permisos 0644, kid ausente o revocado, o de otro par', () => {
    const base = valid();
    const rsa = freshSigning('k1', { type: 'rsa' });
    expect(() => loadEnv({ ...base, ...rsa.env })).toThrow(/Ed25519/);
    const open = freshSigning('k1', { mode: 0o644 });
    expect(() => loadEnv({ ...base, ...open.env })).toThrow(/0400/);
    const group = freshSigning('k1', { mode: 0o440 });
    expect(() => loadEnv({ ...base, ...group.env })).toThrow(/0400/);
    const good = freshSigning('k1');
    expect(() =>
      loadEnv({ ...base, ...good.env, PLATFORM_SIGNING_KID: 'otro' }),
    ).toThrow(/llavero/);
    const revoked = freshSigning('k1', { status: 'revoked' });
    expect(() => loadEnv({ ...base, ...revoked.env })).toThrow(/active/);
    const mismatch = {
      ...good.env,
      PLATFORM_KEYRING_FILE: freshSigning('k1').env.PLATFORM_KEYRING_FILE,
    };
    expect(() => loadEnv({ ...base, ...mismatch })).toThrow(/no coincide/);
    expect(() => loadEnv({ ...base, ...good.env })).not.toThrow();
  });

  it('no incluye la ruta ni el contenido de la clave en los errores', () => {
    const open = freshSigning('k1', { mode: 0o644 });
    try {
      loadEnv({ ...valid(), ...open.env });
    } catch (error) {
      expect((error as Error).message).not.toContain(
        open.env.PLATFORM_SIGNING_KEY_FILE,
      );
    }
  });
});
