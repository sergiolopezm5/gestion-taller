import { ValidationPipe } from '@nestjs/common';
import {
  ContractValidationException,
  validationFields,
} from '../http/contract-exception.filter';
import { HeartbeatDto } from './heartbeat.dto';
import { RegisterDto } from './register.dto';

const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidUnknownValues: true,
  exceptionFactory: (errors) =>
    new ContractValidationException(validationFields(errors)),
});
const run = <T>(type: new () => T, value: unknown) =>
  pipe.transform(value, { type: 'body', metatype: type }) as Promise<T>;
const NONCE = 'AAAAAAAAAAAAAAAAAAAAAA';
const UUID = '7a90c6a4-8f3e-4c6e-9f43-2b1d0f6a1c11';

describe('HeartbeatDto', () => {
  it('acepta el cuerpo del contrato y descarta los campos desconocidos', async () => {
    const dto = await run(HeartbeatDto, {
      nonce: NONCE,
      appVersion: '0.5.0',
      futuro: { x: 1 },
      health: { backend: 'ok', otro: 'x' },
      tenants: [
        { ref: UUID, activeUsers: 3, featuresInUse: ['plateLookup'], extra: 1 },
      ],
    });
    expect(dto).not.toHaveProperty('futuro');
    expect(dto.health).toEqual({ backend: 'ok' });
    expect(dto.tenants[0]).not.toHaveProperty('extra');
  });

  it.each([
    ['nonce con caracteres raros', { nonce: '<script>alert(1)</script>' }],
    ['nonce enorme', { nonce: 'a'.repeat(100_000) }],
    ['versión no semver', { nonce: NONCE, appVersion: '1.0; DROP TABLE' }],
    ['health fuera del enum', { nonce: NONCE, health: { db: '<b>x</b>' } }],
    [
      'error de actualización libre',
      { nonce: NONCE, update: { error: 'cualquier texto' } },
    ],
    [
      'feature desconocida',
      { nonce: NONCE, tenants: [{ ref: UUID, featuresInUse: ['x'] }] },
    ],
    ['ref que no es uuid', { nonce: NONCE, tenants: [{ ref: '../../etc' }] }],
    [
      'activeUsers negativo',
      { nonce: NONCE, tenants: [{ ref: UUID, activeUsers: -1 }] },
    ],
    [
      'activeUsers como texto',
      { nonce: NONCE, tenants: [{ ref: UUID, activeUsers: '3' }] },
    ],
    [
      'demasiados talleres',
      {
        nonce: NONCE,
        tenants: Array.from({ length: 501 }, () => ({ ref: UUID })),
      },
    ],
    ['tenants no es array', { nonce: NONCE, tenants: { ref: UUID } }],
    [
      'lastApplied con tipos erróneos',
      { nonce: NONCE, lastApplied: { seq: 'x', iat: 1.5 } },
    ],
    [
      'fecha de backup inválida',
      { nonce: NONCE, backup: { lastOkAt: 'ayer' } },
    ],
    ['cuerpo vacío', {}],
    [
      'lastApplied como array con objeto',
      { nonce: NONCE, lastApplied: [{ seq: 1, iat: 1 }] },
    ],
    ['lastApplied como array vacío', { nonce: NONCE, lastApplied: [] }],
    ['health como array', { nonce: NONCE, health: [{ db: 'ok' }] }],
    ['backup como array', { nonce: NONCE, backup: [] }],
    ['disk como array', { nonce: NONCE, disk: [{ freeMb: 1 }] }],
    ['update como array', { nonce: NONCE, update: [{}] }],
    ['tenants con arrays vacíos', { nonce: NONCE, tenants: [[]] }],
    [
      'tenants con arrays de objetos',
      { nonce: NONCE, tenants: [[{ ref: UUID }]] },
    ],
    ['tenants con null', { nonce: NONCE, tenants: [null] }],
    [
      'ref en mayúsculas',
      { nonce: NONCE, tenants: [{ ref: UUID.toUpperCase() }] },
    ],
    ['lastApplied como texto', { nonce: NONCE, lastApplied: 'x' }],
  ])('rechaza %s', async (_name, body) => {
    await expect(run(HeartbeatDto, body)).rejects.toBeInstanceOf(
      ContractValidationException,
    );
  });

  it('no refleja el valor recibido en los errores', async () => {
    const hostile = '<img src=x onerror=alert(1)>\u0000';
    const error = await run(HeartbeatDto, { nonce: hostile }).catch((e) => e);
    expect(JSON.stringify(error.fields)).not.toContain('img');
    expect(error.fields).toEqual(['nonce']);
  });

  it('__proto__ y constructor en el cuerpo no contaminan nada', async () => {
    const body = JSON.parse(
      `{"nonce":"${NONCE}","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}`,
    );
    const dto = await run(HeartbeatDto, body);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(dto)).toEqual(['nonce']);
  });
});

describe('RegisterDto', () => {
  it('limita la adopción a 500 y exige uuid v4 en minúsculas', async () => {
    const ok = (n: number) =>
      Array.from({ length: n }, () => ({ adoptionId: UUID }));
    await expect(
      run(RegisterDto, { registrationToken: 't', tenants: ok(500) }),
    ).resolves.toBeDefined();
    await expect(
      run(RegisterDto, { registrationToken: 't', tenants: ok(501) }),
    ).rejects.toBeInstanceOf(ContractValidationException);
    await expect(
      run(RegisterDto, {
        registrationToken: 't',
        tenants: [{ adoptionId: UUID.toUpperCase() }],
      }),
    ).rejects.toBeInstanceOf(ContractValidationException);
    await expect(
      run(RegisterDto, { registrationToken: 'x'.repeat(257) }),
    ).rejects.toBeInstanceOf(ContractValidationException);
  });

  it.each([
    [
      'tenants con arrays vacíos',
      { registrationToken: 't', tenants: [[], []] },
    ],
    [
      'tenants con arrays de objetos',
      { registrationToken: 't', tenants: [[{ adoptionId: UUID }]] },
    ],
    ['tenants con null', { registrationToken: 't', tenants: [null] }],
    ['adoptionId ausente', { registrationToken: 't', tenants: [{}] }],
  ])('register rechaza %s', async (_n, body) => {
    await expect(run(RegisterDto, body)).rejects.toBeInstanceOf(
      ContractValidationException,
    );
  });
});
