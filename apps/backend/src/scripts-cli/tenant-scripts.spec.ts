import * as bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import {
  ArgsError,
  generatePassword,
  MIN_PASSWORD_LENGTH,
  parseAppKeyArgs,
  parseCreateTenantArgs,
  parseSetFeaturesArgs,
  validatePassword,
} from '../../prisma/scripts/lib/args';
import { main as createTenantMain } from '../../prisma/scripts/create-tenant';
import { main as setAppKeyMain } from '../../prisma/scripts/set-tenant-app-key';
import { main as setFeaturesMain } from '../../prisma/scripts/set-tenant-features';

const mockDisconnect = jest.fn();
const mockCreateTenantWithOwner = jest.fn();
const mockTenantFindUnique = jest.fn();
const mockTenantFindMany = jest.fn();
const mockSettingsUpsert = jest.fn();
const mockBrandingUpsert = jest.fn();

jest.mock('@prisma/client', () => ({
  ...jest.requireActual('@prisma/client'),
  PrismaClient: jest.fn().mockImplementation(() => ({
    $disconnect: mockDisconnect,
    tenant: { findUnique: mockTenantFindUnique, findMany: mockTenantFindMany },
    tenantSettings: { upsert: mockSettingsUpsert },
    tenantBranding: { upsert: mockBrandingUpsert },
  })),
}));
jest.mock('../tenants/lib/create-tenant-with-owner', () => ({
  createTenantWithOwner: (...args: unknown[]) =>
    mockCreateTenantWithOwner(...args),
}));

describe('parseCreateTenantArgs', () => {
  it('parsea nombre, email y display-name', () => {
    expect(
      parseCreateTenantArgs([
        '--name',
        '  Taller Norte ',
        '--email',
        'dueno@taller.com',
        '--display-name',
        'Ana',
      ]),
    ).toEqual({
      name: 'Taller Norte',
      email: 'dueno@taller.com',
      displayName: 'Ana',
      askPassword: false,
    });
  });

  it('--ask-password es booleano', () => {
    const args = parseCreateTenantArgs([
      '--name',
      'T',
      '--email',
      'a@b.com',
      '--ask-password',
    ]);
    expect(args.askPassword).toBe(true);
    expect(args.displayName).toBeUndefined();
  });

  it('rechaza --password (la contraseña nunca va por argumento)', () => {
    expect(() =>
      parseCreateTenantArgs([
        '--name',
        'T',
        '--email',
        'a@b.com',
        '--password',
        'secreto123',
      ]),
    ).toThrow(new ArgsError('Opción desconocida: --password'));
  });

  it('rechaza cualquier otra opción desconocida', () => {
    expect(() =>
      parseCreateTenantArgs([
        '--name',
        'T',
        '--email',
        'a@b.com',
        '--role',
        'x',
      ]),
    ).toThrow('Opción desconocida: --role');
  });

  it.each([
    ['sin nombre', ['--email', 'a@b.com']],
    ['sin email', ['--name', 'T']],
    ['email inválido', ['--name', 'T', '--email', 'nope']],
    [
      'nombre de 121 caracteres',
      ['--name', 'a'.repeat(121), '--email', 'a@b.com'],
    ],
    ['valor ausente', ['--name', '--email', 'a@b.com']],
    ['argumento suelto', ['--name', 'T', '--email', 'a@b.com', 'extra']],
  ])('error con %s', (_n, argv) => {
    expect(() => parseCreateTenantArgs(argv)).toThrow(ArgsError);
  });
});

describe('parseSetFeaturesArgs', () => {
  it('--list', () => {
    expect(parseSetFeaturesArgs(['--list'])).toEqual({ mode: 'list' });
  });
  it('--list no se combina', () => {
    expect(() => parseSetFeaturesArgs(['--list', '--tenant', 'x'])).toThrow(
      ArgsError,
    );
  });
  it('set on/off', () => {
    expect(
      parseSetFeaturesArgs(['--tenant', 't1', '--plate-lookup', 'on']),
    ).toEqual({ mode: 'set', tenantId: 't1', plateLookup: true });
    expect(
      parseSetFeaturesArgs(['--tenant', 't1', '--plate-lookup', 'off']),
    ).toEqual({ mode: 'set', tenantId: 't1', plateLookup: false });
  });
  it('--voice-ai solo, y combinado con --plate-lookup', () => {
    expect(
      parseSetFeaturesArgs(['--tenant', 't1', '--voice-ai', 'on']),
    ).toEqual({ mode: 'set', tenantId: 't1', voiceAi: true });
    expect(
      parseSetFeaturesArgs([
        '--tenant',
        't1',
        '--voice-ai',
        'off',
        '--plate-lookup',
        'on',
      ]),
    ).toEqual({
      mode: 'set',
      tenantId: 't1',
      plateLookup: true,
      voiceAi: false,
    });
  });
  it('--fluids-lookup solo y combinado', () => {
    expect(
      parseSetFeaturesArgs(['--tenant', 't1', '--fluids-lookup', 'on']),
    ).toEqual({ mode: 'set', tenantId: 't1', fluidsLookup: true });
    expect(
      parseSetFeaturesArgs([
        '--tenant',
        't1',
        '--fluids-lookup',
        'off',
        '--voice-ai',
        'on',
      ]),
    ).toEqual({
      mode: 'set',
      tenantId: 't1',
      voiceAi: true,
      fluidsLookup: false,
    });
    expect(() =>
      parseSetFeaturesArgs(['--tenant', 't1', '--fluids-lookup', 'yes']),
    ).toThrow(ArgsError);
  });
  it.each([
    ['sin tenant', ['--plate-lookup', 'on']],
    ['valor no válido', ['--tenant', 't1', '--plate-lookup', 'yes']],
    ['voice-ai no válido', ['--tenant', 't1', '--voice-ai', 'yes']],
    ['--list con voice-ai', ['--list', '--voice-ai', 'on']],
    ['sin ninguna feature', ['--tenant', 't1']],
    ['opción desconocida', ['--tenant', 't1', '--plate-lookup', 'on', '--x']],
  ])('error %s', (_n, argv) => {
    expect(() => parseSetFeaturesArgs(argv)).toThrow(ArgsError);
  });
});

describe('contraseñas', () => {
  it('generatePassword: >=16 caracteres y distinta en cada llamada', () => {
    const set = new Set(Array.from({ length: 20 }, () => generatePassword()));
    expect(set.size).toBe(20);
    for (const p of set) expect(p.length).toBeGreaterThanOrEqual(16);
  });
  it('validatePassword exige longitud mínima', () => {
    expect(() => validatePassword('a'.repeat(MIN_PASSWORD_LENGTH - 1))).toThrow(
      ArgsError,
    );
    expect(() =>
      validatePassword('a'.repeat(MIN_PASSWORD_LENGTH)),
    ).not.toThrow();
  });
});

describe('create-tenant main', () => {
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => logSpy.mockRestore());

  it('crea el taller con hash bcrypt de una contraseña generada y desconecta', async () => {
    mockCreateTenantWithOwner.mockResolvedValue({
      tenant: { id: 't1', name: 'Taller Norte' },
      user: { email: 'dueno@taller.com' },
    });

    await createTenantMain([
      '--name',
      'Taller Norte',
      '--email',
      'dueno@taller.com',
    ]);

    expect(mockCreateTenantWithOwner).toHaveBeenCalledTimes(1);
    const input = mockCreateTenantWithOwner.mock.calls[0][1];
    expect(input).toMatchObject({
      workshopName: 'Taller Norte',
      email: 'dueno@taller.com',
    });
    expect(input.passwordHash).toMatch(/^\$2[aby]\$/);

    // La contraseña impresa (una sola vez) es la que genera ese hash.
    const printed = logSpy.mock.calls
      .map((c) => String(c[0]))
      .find((l) => l.includes('contraseña:'));
    const password = printed!.split('contraseña:')[1].trim();
    expect(password.length).toBeGreaterThanOrEqual(16);
    expect(await bcrypt.compare(password, input.passwordHash)).toBe(true);
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
  });

  it('dos ejecuciones generan hashes de contraseñas distintas', async () => {
    mockCreateTenantWithOwner.mockResolvedValue({
      tenant: { id: 't', name: 'T' },
      user: { email: 'a@b.com' },
    });
    await createTenantMain(['--name', 'T', '--email', 'a@b.com']);
    await createTenantMain(['--name', 'T', '--email', 'a@b.com']);
    const [h1, h2] = mockCreateTenantWithOwner.mock.calls.map(
      (c) => c[1].passwordHash,
    );
    expect(h1).not.toBe(h2);
    const hardcoded = ['admin123', 'password', '12345678', 'changeme'];
    for (const p of hardcoded) {
      expect(await bcrypt.compare(p, h1)).toBe(false);
    }
  });

  it('desconecta Prisma aunque falle el alta', async () => {
    mockCreateTenantWithOwner.mockRejectedValue(new Error('duplicado'));
    await expect(
      createTenantMain(['--name', 'T', '--email', 'a@b.com']),
    ).rejects.toThrow('duplicado');
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
  });

  it('--password se rechaza antes de tocar la BD', async () => {
    await expect(
      createTenantMain([
        '--name',
        'T',
        '--email',
        'a@b.com',
        '--password',
        'x',
      ]),
    ).rejects.toThrow('Opción desconocida: --password');
    expect(mockCreateTenantWithOwner).not.toHaveBeenCalled();
  });
});

describe('set-tenant-features main', () => {
  let logSpy: jest.SpyInstance;
  let tableSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    tableSpy = jest.spyOn(console, 'table').mockImplementation(() => undefined);
    mockTenantFindUnique.mockResolvedValue({ id: 't1', name: 'Taller Norte' });
  });
  afterEach(() => {
    logSpy.mockRestore();
    tableSpy.mockRestore();
  });

  it('--voice-ai on solo toca voiceAiAllowed', async () => {
    await setFeaturesMain(['--tenant', 't1', '--voice-ai', 'on']);
    expect(mockSettingsUpsert).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      update: { voiceAiAllowed: true },
      create: { tenantId: 't1', voiceAiAllowed: true },
    });
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
  });

  it('--plate-lookup sigue funcionando y no toca la IA de voz', async () => {
    await setFeaturesMain(['--tenant', 't1', '--plate-lookup', 'off']);
    expect(mockSettingsUpsert).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      update: { plateLookupAllowed: false },
      create: { tenantId: 't1', plateLookupAllowed: false },
    });
  });

  it('las dos opciones a la vez', async () => {
    await setFeaturesMain([
      '--tenant',
      't1',
      '--plate-lookup',
      'on',
      '--voice-ai',
      'off',
    ]);
    expect(mockSettingsUpsert.mock.calls[0][0].update).toEqual({
      plateLookupAllowed: true,
      voiceAiAllowed: false,
    });
  });

  it('--list muestra la columna voiceAiAllowed', async () => {
    mockTenantFindMany.mockResolvedValue([
      {
        id: 't1',
        name: 'Taller Norte',
        createdAt: new Date('2026-01-01T00:00:00Z'),
        settings: {
          plateLookupAllowed: true,
          plateLookupEnabled: true,
          voiceAiAllowed: true,
        },
        _count: { users: 3 },
      },
    ]);
    await setFeaturesMain(['--list']);
    expect(tableSpy.mock.calls[0][0][0]).toMatchObject({
      id: 't1',
      voiceAiAllowed: true,
    });
  });

  it('tenant inexistente: error sin escribir', async () => {
    mockTenantFindUnique.mockResolvedValue(null);
    await expect(
      setFeaturesMain(['--tenant', 'x', '--voice-ai', 'on']),
    ).rejects.toThrow('No existe el tenant x');
    expect(mockSettingsUpsert).not.toHaveBeenCalled();
  });
});

describe('parseAppKeyArgs', () => {
  it('--rotate <tenantId>', () => {
    expect(parseAppKeyArgs(['--rotate', ' t1 '])).toEqual({ tenantId: 't1' });
  });

  it('rechaza sin --rotate, sin valor y opciones desconocidas', () => {
    expect(() => parseAppKeyArgs([])).toThrow('Falta --rotate');
    expect(() => parseAppKeyArgs(['--rotate'])).toThrow('Falta el valor');
    expect(() => parseAppKeyArgs(['--tenant', 't1'])).toThrow('desconocida');
    expect(() => parseAppKeyArgs(['t1'])).toThrow('inesperado');
  });
});

describe('set-tenant-app-key main', () => {
  const p2002 = () =>
    new Prisma.PrismaClientKnownRequestError('unique', {
      code: 'P2002',
      clientVersion: 'test',
    });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    mockTenantFindUnique.mockResolvedValue({ id: 't1', name: 'Taller Norte' });
    mockBrandingUpsert.mockResolvedValue({ id: 'b1' });
  });
  afterEach(() => jest.restoreAllMocks());

  it('genera una clave de 24 caracteres base64url, hace upsert y avisa', async () => {
    await setAppKeyMain(['--rotate', 't1']);
    const args = mockBrandingUpsert.mock.calls[0][0];
    expect(args.where).toEqual({ tenantId: 't1' });
    expect(args.update.appKey).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(args.create).toEqual({ tenantId: 't1', appKey: args.update.appKey });
    const out = (console.log as jest.Mock).mock.calls.flat().join('\n');
    expect(out).toContain('pierden el icono');
    expect(mockDisconnect).toHaveBeenCalled();
  });

  it('reintenta si la clave choca (P2002), hasta 3 veces', async () => {
    mockBrandingUpsert
      .mockRejectedValueOnce(p2002())
      .mockResolvedValueOnce({ id: 'b1' });
    await setAppKeyMain(['--rotate', 't1']);
    expect(mockBrandingUpsert).toHaveBeenCalledTimes(2);

    mockBrandingUpsert.mockReset().mockRejectedValue(p2002());
    await expect(setAppKeyMain(['--rotate', 't1'])).rejects.toThrow(
      'tras 3 intentos',
    );
    expect(mockBrandingUpsert).toHaveBeenCalledTimes(3);
  });

  it('tenant inexistente: error sin escribir', async () => {
    mockTenantFindUnique.mockResolvedValue(null);
    await expect(setAppKeyMain(['--rotate', 'x'])).rejects.toThrow(
      'No existe el tenant x',
    );
    expect(mockBrandingUpsert).not.toHaveBeenCalled();
  });
});
