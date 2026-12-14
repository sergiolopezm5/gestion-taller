import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import {
  FluidsPlateQueryDto,
  IadaModelsQueryDto,
  IadaSelectDto,
  IadaTypesQueryDto,
  LookupFluidsDto,
  SelectFluidsDto,
} from './dto/fluids.dto';
import { VehicleFluidsController } from './vehicle-fluids.controller';

const proto = VehicleFluidsController.prototype;
const rolesOf = (fn: unknown) =>
  [...(Reflect.getMetadata(ROLES_KEY, fn as object) as string[])].sort();

describe('VehicleFluidsController (metadatos)', () => {
  it('guards a nivel de clase en el orden JwtAuth, Tenant, Roles', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, VehicleFluidsController),
    ).toEqual([JwtAuthGuard, TenantGuard, RolesGuard]);
  });

  it('GET lo leen todos los roles del taller', () => {
    expect(rolesOf(proto.list)).toEqual(
      ['ADMIN', 'ADMINISTRATION', 'MECHANIC', 'RECEPTIONIST'].sort(),
    );
  });

  it.each(['lookup', 'select'] as const)(
    '%s solo ADMIN, RECEPTIONIST y MECHANIC (no ADMINISTRATION)',
    (name) => {
      expect(rolesOf(proto[name])).toEqual([
        'ADMIN',
        'MECHANIC',
        'RECEPTIONIST',
      ]);
    },
  );

  it('RolesGuard real: ADMINISTRATION no puede consultar y SUPERADMIN sí (implica ADMIN)', () => {
    const guard = new RolesGuard(new Reflector());
    const ctx = (role: string, handler: unknown) =>
      ({
        getHandler: () => handler,
        getClass: () => VehicleFluidsController,
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      }) as never;
    expect(guard.canActivate(ctx('ADMINISTRATION', proto.lookup))).toBe(false);
    expect(guard.canActivate(ctx('ADMINISTRATION', proto.select))).toBe(false);
    expect(guard.canActivate(ctx('ADMINISTRATION', proto.list))).toBe(true);
    expect(guard.canActivate(ctx('SUPERADMIN', proto.lookup))).toBe(true);
  });

  it.each(['iadaMakes', 'iadaModels', 'iadaTypes', 'iadaSelect'] as const)(
    '%s (IADA): solo ADMIN, RECEPTIONIST y MECHANIC, y ADMINISTRATION queda fuera',
    (name) => {
      expect(rolesOf(proto[name])).toEqual([
        'ADMIN',
        'MECHANIC',
        'RECEPTIONIST',
      ]);
      const guard = new RolesGuard(new Reflector());
      const ctx = (role: string) =>
        ({
          getHandler: () => proto[name],
          getClass: () => VehicleFluidsController,
          switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
        }) as never;
      expect(guard.canActivate(ctx('ADMINISTRATION'))).toBe(false);
      expect(guard.canActivate(ctx('SUPERADMIN'))).toBe(true);
      expect(guard.canActivate(ctx('MECHANIC'))).toBe(true);
    },
  );
});

describe('DTO de fluidos con createValidationPipe', () => {
  const pipe = createValidationPipe();
  const run = (type: new () => object, value: unknown) =>
    pipe.transform(value, { type: 'body', metatype: type, data: '' });
  const rejects = async (type: new () => object, value: unknown) => {
    await expect(run(type, value)).rejects.toMatchObject({ status: 400 });
  };

  describe('plate (GET)', () => {
    it.each(['5502NCV', '5502 ncv', '5502-NCV', '1234BCD'])(
      'acepta %j',
      async (plate) => {
        await expect(
          run(FluidsPlateQueryDto, { plate }),
        ).resolves.toBeDefined();
      },
    );
    it.each([
      undefined,
      '',
      'HOLA',
      '55NCV',
      '5502NCVX',
      12345,
      'x'.repeat(16),
    ])('rechaza %j', async (plate) => rejects(FluidsPlateQueryDto, { plate }));
  });

  describe('lookup', () => {
    it('source es opcional y admite CASTROL y TOTALENERGIES', async () => {
      await expect(
        run(LookupFluidsDto, { plate: '5502NCV' }),
      ).resolves.toBeDefined();
      for (const source of ['CASTROL', 'TOTALENERGIES'])
        await expect(
          run(LookupFluidsDto, { plate: '5502NCV', source }),
        ).resolves.toMatchObject({ source });
    });
    it.each(['IADA', 'castrol', '', 'OTRA', 1])(
      'rechaza source %j (IADA queda para T-0072)',
      async (source) => rejects(LookupFluidsDto, { plate: '5502NCV', source }),
    );
    it('rechaza matrícula inválida', async () => {
      await rejects(LookupFluidsDto, { plate: '000' });
    });
  });

  describe('select', () => {
    const ok = {
      plate: '5502NCV',
      source: 'CASTROL',
      sourceVehicleId: '144886',
    };
    it('acepta ids de Castrol (numéricos) y de Total (alfanuméricos)', async () => {
      await expect(run(SelectFluidsDto, ok)).resolves.toBeDefined();
      await expect(
        run(SelectFluidsDto, {
          ...ok,
          source: 'TOTALENERGIES',
          sourceVehicleId: 'FawEcAxbo_-1',
        }),
      ).resolves.toBeDefined();
    });
    it('recorta espacios del id', async () => {
      await expect(
        run(SelectFluidsDto, { ...ok, sourceVehicleId: '  144886 ' }),
      ).resolves.toMatchObject({ sourceVehicleId: '144886' });
    });
    it.each([
      '',
      'a b',
      '../../etc',
      '1;DROP',
      "x'y",
      '<script>',
      '1/2',
      'id\n1',
      'x'.repeat(65),
      144886,
      null,
    ])('rechaza sourceVehicleId %j', async (sourceVehicleId) =>
      rejects(SelectFluidsDto, { ...ok, sourceVehicleId }),
    );
    it('acepta un id de 64 caracteres (límite)', async () => {
      await expect(
        run(SelectFluidsDto, { ...ok, sourceVehicleId: 'a'.repeat(64) }),
      ).resolves.toBeDefined();
    });
    it('source obligatorio y sin IADA', async () => {
      await rejects(SelectFluidsDto, { ...ok, source: undefined });
      await rejects(SelectFluidsDto, { ...ok, source: 'IADA' });
    });
    it('whitelist elimina campos extra (tenantId, createdById, vehicleLabel)', async () => {
      const out = (await run(SelectFluidsDto, {
        ...ok,
        tenantId: 'otro',
        createdById: 'x',
        vehicleLabel: 'falsa',
      })) as Record<string, unknown>;
      expect(out).toEqual(plainToInstance(SelectFluidsDto, ok));
      expect(out).not.toHaveProperty('tenantId');
      expect(out).not.toHaveProperty('vehicleLabel');
    });
    it('whitelist en lookup', async () => {
      const out = (await run(LookupFluidsDto, {
        plate: '5502NCV',
        tenantId: 'otro',
      })) as Record<string, unknown>;
      expect(out).not.toHaveProperty('tenantId');
    });
  });
});

describe('DTO de IADA con createValidationPipe', () => {
  const pipe = createValidationPipe();
  const run = (type: new () => object, value: unknown) =>
    pipe.transform(value, { type: 'query', metatype: type, data: '' });
  const rejects = async (type: new () => object, value: unknown) => {
    await expect(run(type, value)).rejects.toMatchObject({ status: 400 });
  };
  const goodIds = ['d9fe4c31099efeab', 'A1', 'a'.repeat(32), '0'];
  const badIds = [
    undefined,
    null,
    '',
    '   ',
    'a'.repeat(33),
    'a b',
    '../x',
    'a-b',
    'a_b',
    "x'y",
    '1;DROP',
    '<script>',
    'id\n1',
    'a&action=Evil',
    'ñ',
    12,
    ['a', 'b'],
    { $ne: 'x' },
  ];

  it.each([
    ['IadaModelsQueryDto', IadaModelsQueryDto, 'makeId'],
    ['IadaTypesQueryDto', IadaTypesQueryDto, 'modelId'],
  ] as const)('%s acepta ids y recorta espacios', async (_n, dto, field) => {
    for (const id of goodIds)
      await expect(run(dto, { [field]: id })).resolves.toMatchObject({
        [field]: id,
      });
    await expect(run(dto, { [field]: ' ab12 ' })).resolves.toMatchObject({
      [field]: 'ab12',
    });
  });

  it.each([
    ['IadaModelsQueryDto', IadaModelsQueryDto, 'makeId'],
    ['IadaTypesQueryDto', IadaTypesQueryDto, 'modelId'],
  ] as const)(
    '%s rechaza ids con caracteres raros o de más de 32',
    async (_n, dto, field) => {
      for (const id of badIds) await rejects(dto, { [field]: id });
    },
  );

  describe('IadaSelectDto', () => {
    const ok = { plate: '5502 NCV', typeId: '709ab9376fa8ca99' };
    it('acepta matrícula con espacios y typeId válido', async () => {
      await expect(run(IadaSelectDto, ok)).resolves.toMatchObject(ok);
    });
    it('rechaza typeId raro o largo', async () => {
      for (const typeId of badIds)
        await rejects(IadaSelectDto, { ...ok, typeId });
    });
    it('rechaza matrícula inválida o ausente', async () => {
      for (const plate of [
        undefined,
        '',
        'HOLA',
        '55NCV',
        'x'.repeat(16),
        5502,
      ])
        await rejects(IadaSelectDto, { ...ok, plate });
    });
    it('whitelist: tenantId, source o vehicleLabel del cliente se descartan', async () => {
      const out = (await run(IadaSelectDto, {
        ...ok,
        tenantId: 'otro',
        source: 'CASTROL',
        vehicleLabel: 'falsa',
        label: 'x',
      })) as Record<string, unknown>;
      expect(Object.keys(out).sort()).toEqual(['plate', 'typeId']);
    });
  });
});
