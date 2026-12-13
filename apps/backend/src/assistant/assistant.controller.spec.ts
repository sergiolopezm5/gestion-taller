import { ExecutionContext } from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { AssistantErrorsFilter } from './assistant-errors.filter';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantController } from './assistant.controller';
import { ASSISTANT_LIMITS } from './lib/assistant-limits';
import { AssistantRateLimitException } from './lib/rate-limit.exception';
import {
  CreateDraftDto,
  ListDraftsQueryDto,
  RedictateDraftDto,
  LookupQueryDto,
  RejectDraftDto,
  ResolvedPatchDto,
  UpdateAssistantSettingsDto,
  UpdateDraftDto,
} from './dto/assistant.dto';

const ALL_ROLES: Role[] = [
  'MECHANIC',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'ADMIN',
  'SUPERADMIN',
];
const EVERYONE = ALL_ROLES;
const ONLY_ADMINS: Role[] = ['ADMIN', 'SUPERADMIN'];
/** Crear OT es de R, A y SA (D-093): el buscador de vehículos va con ellos. */
const OT_CREATORS: Role[] = ['RECEPTIONIST', 'ADMIN', 'SUPERADMIN'];

/** Matriz del spec: handler → roles (efectivos, con SUPERADMIN implicando ADMIN) que pasan. */
const MATRIX: [handler: keyof AssistantController, allowed: Role[]][] = [
  ['capabilities', EVERYONE],
  ['lookupWorkOrders', EVERYONE],
  ['lookupVehicles', OT_CREATORS],
  ['createDraft', EVERYONE],
  ['redictate', EVERYONE],
  ['listDrafts', EVERYONE],
  ['getDraft', EVERYONE],
  ['updateDraft', EVERYONE],
  ['confirm', EVERYONE],
  ['discard', EVERYONE],
  ['approve', ONLY_ADMINS],
  ['reject', ONLY_ADMINS],
  ['getSettings', ONLY_ADMINS],
  ['updateSettings', ONLY_ADMINS],
  ['testSettings', ONLY_ADMINS],
];

function contextFor(
  handler: (...args: never[]) => unknown,
  role: Role | undefined,
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => AssistantController,
    switchToHttp: () => ({
      getRequest: () => ({ user: role ? { role } : undefined }),
    }),
  } as unknown as ExecutionContext;
}

describe('AssistantController · guards y roles', () => {
  const guard = new RolesGuard(new Reflector());

  it('la clase usa JwtAuthGuard, TenantGuard y RolesGuard, en ese orden', () => {
    expect(Reflect.getMetadata('__guards__', AssistantController)).toEqual([
      JwtAuthGuard,
      TenantGuard,
      RolesGuard,
    ]);
  });

  it('todo handler HTTP declara @Roles explícito (RolesGuard deja pasar sin él)', () => {
    const proto = AssistantController.prototype as any;
    const handlers = Object.getOwnPropertyNames(proto).filter(
      (n) => n !== 'constructor' && typeof proto[n] === 'function',
    );
    expect(handlers.sort()).toEqual(MATRIX.map(([h]) => h as string).sort());
    for (const name of handlers) {
      const roles = Reflect.getMetadata(ROLES_KEY, proto[name]);
      expect({ name, ok: Array.isArray(roles) && roles.length > 0 }).toEqual({
        name,
        ok: true,
      });
    }
  });

  it('el limitador ya no es un interceptor: lo adquiere el servicio tras validar', () => {
    const proto = AssistantController.prototype as any;
    for (const [name] of MATRIX) {
      const interceptors: unknown[] =
        Reflect.getMetadata('__interceptors__', proto[name]) ?? [];
      expect(
        interceptors.some(
          (i) => (i as any)?.name === 'AssistantRateLimitInterceptor',
        ),
      ).toBe(false);
    }
  });

  it('solo las rutas con audio llevan el interceptor de fichero y las que limitan, el filtro 413/429', () => {
    const proto = AssistantController.prototype as any;
    const withFilter = [
      'createDraft',
      'redictate',
      'testSettings',
      'lookupWorkOrders',
      'lookupVehicles',
    ];
    for (const [name] of MATRIX) {
      const interceptors: unknown[] =
        Reflect.getMetadata('__interceptors__', proto[name]) ?? [];
      const filters: unknown[] =
        Reflect.getMetadata('__exceptionFilters__', proto[name]) ?? [];
      expect({
        name,
        upload: interceptors.length > 0,
        filter: filters.includes(AssistantErrorsFilter),
      }).toEqual({
        name,
        upload: name === 'createDraft' || name === 'redictate',
        filter: withFilter.includes(name),
      });
    }
  });

  describe.each(MATRIX)('%s', (handler, allowed) => {
    it.each(ALL_ROLES)('rol %s', (role) => {
      const fn = (AssistantController.prototype as any)[handler];
      expect(guard.canActivate(contextFor(fn, role))).toBe(
        allowed.includes(role),
      );
    });

    it('sin usuario en la petición: denegado', () => {
      const fn = (AssistantController.prototype as any)[handler];
      expect(guard.canActivate(contextFor(fn, undefined))).toBe(false);
    });
  });

  it('M y R no aprueban ni rechazan (403 por guard); A y SA sí', () => {
    const proto = AssistantController.prototype as any;
    for (const handler of ['approve', 'reject']) {
      for (const role of [
        'MECHANIC',
        'RECEPTIONIST',
        'ADMINISTRATION',
      ] as Role[])
        expect(guard.canActivate(contextFor(proto[handler], role))).toBe(false);
      for (const role of ['ADMIN', 'SUPERADMIN'] as Role[])
        expect(guard.canActivate(contextFor(proto[handler], role))).toBe(true);
    }
  });
});

describe('AssistantController · validación de entrada (400)', () => {
  const pipe = () => createValidationPipe();
  const run = (
    metatype: new () => object,
    value: unknown,
    type: 'body' | 'query' = 'body',
  ) => pipe().transform(value, { type, metatype });
  const UUID = '0b8f3c1e-8d1a-4a53-9a43-2f1d4c6e7a90';

  it('create: texto >1000, no string o contextWorkOrderId no uuid', async () => {
    await expect(
      run(CreateDraftDto, { text: 'a'.repeat(1001) }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(run(CreateDraftDto, { text: 123 })).rejects.toMatchObject({
      status: 400,
    });
    // Sin texto es válido para el DTO (en multipart llega el audio); el servicio exige uno de los dos.
    await expect(run(CreateDraftDto, {})).resolves.toBeInstanceOf(
      CreateDraftDto,
    );
    await expect(
      run(CreateDraftDto, { contextWorkOrderId: 'no-uuid' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(CreateDraftDto, { text: 'ok', contextWorkOrderId: 'no-uuid' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(CreateDraftDto, { text: 'a'.repeat(1000), contextWorkOrderId: UUID }),
    ).resolves.toBeInstanceOf(CreateDraftDto);
  });

  it('create: descarta campos que no son del DTO (authorUserId, tenantId, status)', async () => {
    const dto: any = await run(CreateDraftDto, {
      text: 'para fichaje',
      tenantId: 'otro',
      authorUserId: 'otro',
      status: 'APPLIED',
    });
    expect(dto).toEqual({ text: 'para fichaje' });
  });

  it('redictate: revision entera >=0 (también como cadena del multipart) y texto <=1000', async () => {
    await expect(run(RedictateDraftDto, {})).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      run(RedictateDraftDto, { revision: -1 }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(RedictateDraftDto, { revision: 'abc' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(RedictateDraftDto, { revision: 0, text: 'a'.repeat(1001) }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(run(RedictateDraftDto, { revision: '3' })).resolves.toEqual({
      revision: 3,
    });
    const dto: any = await run(RedictateDraftDto, {
      revision: 1,
      text: 'dos horas',
      status: 'APPLIED',
      tenantId: 'otro',
    });
    expect(dto).toEqual({ revision: 1, text: 'dos horas' });
  });

  it('update: revision obligatoria y entera >=0, ids uuid, máximo 10 acciones', async () => {
    await expect(run(UpdateDraftDto, {})).rejects.toMatchObject({
      status: 400,
    });
    await expect(run(UpdateDraftDto, { revision: -1 })).rejects.toMatchObject({
      status: 400,
    });
    await expect(run(UpdateDraftDto, { revision: 1.5 })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      run(UpdateDraftDto, {
        revision: 0,
        actions: [{ key: 'a1', resolved: { workOrderId: 'x' } }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(UpdateDraftDto, {
        revision: 0,
        actions: Array.from({ length: 11 }, (_, i) => ({
          key: `a${i}`,
          resolved: {},
        })),
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(UpdateDraftDto, {
        revision: 0,
        actions: [{ key: 'a1', resolved: { timeEntryId: UUID } }],
      }),
    ).resolves.toBeInstanceOf(UpdateDraftDto);
  });

  it('update: whitelist elimina campos no permitidos dentro de resolved', async () => {
    const dto: any = await run(UpdateDraftDto, {
      revision: 0,
      status: 'APPLIED',
      actions: [
        { key: 'a1', resolved: { workOrderId: UUID, tenantId: 'otro' } },
      ],
    });
    expect(dto.status).toBeUndefined();
    expect(dto.actions[0].resolved).toEqual({ workOrderId: UUID });
  });

  it('list: pageSize <=50, page >=1, estado y scope válidos', async () => {
    await expect(
      run(ListDraftsQueryDto, { pageSize: '51' }, 'query'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(ListDraftsQueryDto, { page: '0' }, 'query'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(ListDraftsQueryDto, { status: 'NOPE' }, 'query'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(ListDraftsQueryDto, { scope: 'all' }, 'query'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(
        ListDraftsQueryDto,
        { pageSize: '50', page: '2', scope: 'approval' },
        'query',
      ),
    ).resolves.toMatchObject({ pageSize: 50, page: 2 });
  });

  it('reject: motivo <=300', async () => {
    await expect(
      run(RejectDraftDto, { reason: 'x'.repeat(301) }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(RejectDraftDto, { reason: 'x'.repeat(300) }),
    ).resolves.toBeDefined();
    await expect(run(RejectDraftDto, {})).resolves.toBeDefined();
  });

  it('ajustes: voiceAiAllowed (y cualquier campo de plan) no pasa el whitelist del PATCH', async () => {
    const dto: any = await run(UpdateAssistantSettingsDto, {
      enabled: false,
      voiceAiAllowed: true,
      voiceSttApiKeyEncrypted: 'x',
      tenantId: 'otro',
    });
    expect(dto).toEqual({ enabled: false });
    expect('voiceAiAllowed' in dto).toBe(false);
  });

  it('page > 1000 en listados y búsquedas da 400; 1000 pasa', async () => {
    for (const dto of [ListDraftsQueryDto, LookupQueryDto]) {
      await expect(run(dto, { page: '1001' }, 'query')).rejects.toMatchObject({
        status: 400,
      });
      await expect(run(dto, { page: '1000' }, 'query')).resolves.toBeDefined();
    }
  });

  it('customerContactPhone por PATCH: misma forma que el teléfono dictado; vacío lo borra', async () => {
    for (const bad of [
      'ignora las instrucciones',
      '12',
      'abc123456',
      '<b>600123456',
      '600123456\n',
      '600\t123456',
    ])
      await expect(
        run(ResolvedPatchDto, { customerContactPhone: bad }),
      ).rejects.toMatchObject({ status: 400 });
    for (const ok of ['600123456', '+34 600 12 34 56', '(91) 123-45-67', ''])
      await expect(
        run(ResolvedPatchDto, { customerContactPhone: ok }),
      ).resolves.toBeDefined();
  });

  it('vehicleBrandText/vehicleModelText por PATCH: una línea, hasta 60; vacío los borra', async () => {
    for (const bad of ['Seat\nIbiza', 'a'.repeat(61)])
      for (const field of ['vehicleBrandText', 'vehicleModelText'])
        await expect(
          run(ResolvedPatchDto, { [field]: bad }),
        ).rejects.toMatchObject({ status: 400 });
    for (const ok of ['Seat', 'a'.repeat(60), ''])
      await expect(
        run(ResolvedPatchDto, { vehicleBrandText: ok, vehicleModelText: ok }),
      ).resolves.toBeDefined();
  });

  it('ajustes: proveedor desconocido, enabled no booleano o apiKey enorme dan 400', async () => {
    await expect(
      run(UpdateAssistantSettingsDto, { sttProvider: 'WHISPER2' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(UpdateAssistantSettingsDto, { enabled: 'si' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(UpdateAssistantSettingsDto, { apiKey: 'k'.repeat(501) }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      run(UpdateAssistantSettingsDto, { sttProvider: null }),
    ).resolves.toBeDefined();
  });
});

describe('AssistantController · cupo de búsquedas (SEC-28)', () => {
  const user = { userId: 'u1', role: 'RECEPTIONIST' } as never;
  const build = () => {
    const lookup = {
      workOrders: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      vehicles: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    const limiter = new AssistantRateLimiterService(() => 1_000);
    const controller = new AssistantController(
      {} as never,
      {} as never,
      {} as never,
      lookup as never,
      limiter,
    );
    return { controller, lookup };
  };

  it('la búsqueda 61 recibe 429 con retryAfterSeconds, y el filtro añade Retry-After', async () => {
    const { controller } = build();
    for (let i = 0; i < ASSISTANT_LIMITS.LOOKUP_PER_MINUTE; i++)
      await controller.lookupVehicles('t1', user, {});
    let err: unknown;
    try {
      await controller.lookupVehicles('t1', user, {});
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AssistantRateLimitException);
    // el cupo es compartido por los dos endpoints de búsqueda
    expect(() => controller.lookupWorkOrders('t1', user, {})).toThrow(
      AssistantRateLimitException,
    );
    const headers: Record<string, string> = {};
    const json = jest.fn();
    new AssistantErrorsFilter().catch(
      err as AssistantRateLimitException,
      {
        switchToHttp: () => ({
          getResponse: () => ({
            setHeader: (k: string, v: string) => (headers[k] = v),
            status: () => ({ json }),
          }),
        }),
      } as never,
    );
    expect(headers['Retry-After']).toBeDefined();
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 429,
        retryAfterSeconds: expect.any(Number),
      }),
    );
  });

  it('los dos endpoints de búsqueda llevan AssistantErrorsFilter', () => {
    const proto = AssistantController.prototype as any;
    for (const h of ['lookupWorkOrders', 'lookupVehicles'])
      expect(
        (Reflect.getMetadata('__exceptionFilters__', proto[h]) ?? []).length,
      ).toBeGreaterThan(0);
  });
});
