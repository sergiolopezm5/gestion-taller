import { BadRequestException } from '@nestjs/common';
import { createValidationPipe } from './validation.pipe';
import { UpdateTenantSettingsDto } from '../../settings/dto/update-tenant-settings.dto';
import { UpdateBrandingDto } from '../../settings/dto/update-branding.dto';
import { CreateTenantUserDto } from '../../users/dto/create-tenant-user.dto';
import { UpdateTenantUserDto } from '../../users/dto/update-tenant-user.dto';
import { UpdateWorkOrderCardPrefsDto } from '../../users/dto/update-work-order-card-prefs.dto';
import { ConnectIcloudDto } from '../../calendar-integrations/dto/connect-icloud.dto';
import {
  CreateDisplayScreenDto,
  UpdateDisplayScreenDto,
} from '../../display-screens/dto/display-screen.dto';
import { PurgeDataDto } from '../../maintenance/dto/purge-data.dto';
import { UpdateAssistantSettingsDto } from '../../assistant/dto/assistant.dto';
import { UpdateAiSettingsDto } from '../../estimations/dto/estimations.dto';
import { CreateBayDto, UpdateBayDto } from '../../capacity/dto/capacity.dto';
import { UpdateWorkOrderColumnDto } from '../../work-orders/workflow/dto/update-work-order-column.dto';

type Case = {
  name: string;
  cls: new () => object;
  /** Cuerpo mínimo válido. */
  base: Record<string, unknown>;
  limits: Record<string, number>;
  /** Campos con un valor válido de forma propia (email). */
  make?: Record<string, (n: number) => string>;
  /** Mensaje propio del DTO en lugar del genérico. */
  message?: Record<string, string>;
};

/** Dominio de `n` caracteres con etiquetas cortas (válido para email). */
function hostOfLength(n: number): string {
  let host = '';
  while (host.length + 52 < n - 4) host += `${'b'.repeat(50)}.`;
  return `${host}${'b'.repeat(n - host.length - 4)}.com`;
}
const email = (n: number) => `a@${hostOfLength(n - 2)}`;

const CASES: Case[] = [
  {
    name: 'UpdateTenantSettingsDto',
    cls: UpdateTenantSettingsDto,
    base: {},
    limits: {
      companyName: 200,
      companyCif: 20,
      companyAddress: 300,
      companyCity: 100,
      companyProvince: 100,
      companyPostalCode: 20,
      companyPhone: 50,
      companyEmail: 254,
      invoiceFooterText: 2000,
    },
  },
  {
    name: 'CreateTenantUserDto',
    cls: CreateTenantUserDto,
    base: { email: 'a@b.com', password: 'abcdefgh', role: 'MECHANIC' },
    limits: { email: 254, password: 128 },
    make: { email },
  },
  {
    name: 'UpdateTenantUserDto',
    cls: UpdateTenantUserDto,
    base: {},
    limits: { email: 254 },
    make: { email },
  },
  {
    name: 'ConnectIcloudDto',
    cls: ConnectIcloudDto,
    base: { username: 'a@b.com', appSpecificPassword: 'abcdefgh' },
    limits: { username: 254, appSpecificPassword: 100 },
    make: { username: email },
  },
  {
    name: 'CreateDisplayScreenDto',
    cls: CreateDisplayScreenDto,
    base: {},
    limits: { name: 80 },
  },
  {
    name: 'UpdateDisplayScreenDto',
    cls: UpdateDisplayScreenDto,
    base: {},
    limits: { name: 80 },
  },
  {
    name: 'PurgeDataDto',
    cls: PurgeDataDto,
    base: {
      appointments: true,
      workOrders: true,
      documents: true,
      confirmation: 'x',
    },
    limits: { confirmation: 20 },
  },
  {
    name: 'UpdateBrandingDto',
    cls: UpdateBrandingDto,
    base: {},
    limits: { appShortName: 12 },
    message: {
      appShortName: 'El nombre corto no puede pasar de 12 caracteres',
    },
  },
  {
    name: 'UpdateAssistantSettingsDto',
    cls: UpdateAssistantSettingsDto,
    base: {},
    limits: { sttModel: 120, apiKey: 500 },
  },
  {
    name: 'UpdateAiSettingsDto',
    cls: UpdateAiSettingsDto,
    base: { provider: 'GEMINI' },
    limits: { model: 120, baseUrl: 300, apiKey: 400 },
  },
  {
    name: 'CreateBayDto',
    cls: CreateBayDto,
    base: { name: 'x' },
    limits: { name: 60 },
  },
  {
    name: 'UpdateBayDto',
    cls: UpdateBayDto,
    base: {},
    limits: { name: 60 },
  },
  {
    name: 'UpdateWorkOrderColumnDto',
    cls: UpdateWorkOrderColumnDto,
    base: {},
    limits: { name: 80 },
  },
];

const pipe = createValidationPipe();

async function errorsOf(cls: new () => object, body: object) {
  try {
    await pipe.transform(body, { type: 'body', metatype: cls });
    return [];
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    const res = (e as BadRequestException).getResponse() as {
      errors: { field: string; constraint: string; message: string }[];
    };
    return res.errors;
  }
}

describe.each(CASES)('$name límites de longitud', (c) => {
  const value = (field: string, n: number) =>
    c.make?.[field]?.(n) ?? 'a'.repeat(n);

  it.each(Object.entries(c.limits))(
    '%s: acepta el límite exacto (%i)',
    async (field, max) => {
      expect(
        await errorsOf(c.cls, { ...c.base, [field]: value(field, max) }),
      ).toEqual([]);
    },
  );

  it.each(Object.entries(c.limits))(
    '%s: rechaza límite+1 (%i)',
    async (field, max) => {
      const errors = await errorsOf(c.cls, {
        ...c.base,
        [field]: value(field, max + 1),
      });
      // Un email largo también incumple isEmail: basta con que aparezca maxLength.
      const own = errors.filter((e) => e.constraint === 'maxLength');
      if (field !== 'email' && field !== 'username') {
        expect(errors).toHaveLength(1);
      }
      expect(own).toHaveLength(1);
      expect(own[0].field).toBe(field);
      expect(own[0].message).toBe(
        c.message?.[field] ?? `Máximo ${max} caracteres`,
      );
    },
  );
});

describe('UpdateWorkOrderCardPrefsDto: 80 caracteres por elemento', () => {
  it.each(['visibleFields', 'fieldOrder'])('%s', async (field) => {
    const base = { mode: 'STANDARD', visibleFields: ['a'] };
    const ok = await errorsOf(UpdateWorkOrderCardPrefsDto, {
      ...base,
      [field]: ['a'.repeat(80)],
    });
    expect(ok).toEqual([]);
    const errors = await errorsOf(UpdateWorkOrderCardPrefsDto, {
      ...base,
      [field]: ['a'.repeat(81)],
    });
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe(field);
    expect(errors[0].constraint).toBe('maxLength');
    expect(errors[0].message).toBe('Máximo 80 caracteres');
  });
});

describe('Contraseñas', () => {
  it('usuario: 128 pasa y 129 falla', async () => {
    const base = { email: 'a@b.com', role: 'MECHANIC' };
    expect(
      await errorsOf(CreateTenantUserDto, {
        ...base,
        password: 'a'.repeat(128),
      }),
    ).toEqual([]);
    const errors = await errorsOf(CreateTenantUserDto, {
      ...base,
      password: 'a'.repeat(129),
    });
    expect(errors.map((e) => [e.field, e.message])).toEqual([
      ['password', 'Máximo 128 caracteres'],
    ]);
  });

  it('iCloud: 7 y 101 caracteres fallan; 8 y 100 pasan', async () => {
    const body = (p: string) => ({
      username: 'a@b.com',
      appSpecificPassword: p,
    });
    for (const n of [8, 100]) {
      expect(await errorsOf(ConnectIcloudDto, body('a'.repeat(n)))).toEqual([]);
    }
    const short = await errorsOf(ConnectIcloudDto, body('a'.repeat(7)));
    expect(short.map((e) => [e.field, e.message])).toEqual([
      ['appSpecificPassword', 'Mínimo 8 caracteres'],
    ]);
    const long = await errorsOf(ConnectIcloudDto, body('a'.repeat(101)));
    expect(long.map((e) => [e.field, e.message])).toEqual([
      ['appSpecificPassword', 'Máximo 100 caracteres'],
    ]);
  });
});

describe('UpdateTenantSettingsDto: mensajes bajo el campo', () => {
  it.each(['workdayStartTime', 'workdayEndTime'])(
    '%s «25:00» da «Formato HH:MM»',
    async (field) => {
      const errors = await errorsOf(UpdateTenantSettingsDto, {
        [field]: '25:00',
      });
      expect(errors).toEqual([
        { field, constraint: 'matches', message: 'Formato HH:MM' },
      ]);
    },
  );

  it.each(['brandColor', 'ctaColor'])(
    '%s «red» da «Color no válido (#RRGGBB)»',
    async (field) => {
      const errors = await errorsOf(UpdateTenantSettingsDto, {
        [field]: 'red',
      });
      expect(errors).toEqual([
        {
          field,
          constraint: 'matches',
          message: 'Color no válido (#RRGGBB)',
        },
      ]);
    },
  );

  it('companyEmail no valida formato (no bloquea datos guardados)', async () => {
    expect(
      await errorsOf(UpdateTenantSettingsDto, { companyEmail: 'no-es-email' }),
    ).toEqual([]);
  });
});
