import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateBrandingDto } from './update-branding.dto';
import { UpdateTenantSettingsDto } from './update-tenant-settings.dto';

const check = async (body: object) => {
  const dto = plainToInstance(UpdateBrandingDto, body);
  return { dto, errors: await validate(dto, { whitelist: true }) };
};

describe('UpdateBrandingDto', () => {
  it('12 caracteres valen; 13 → error', async () => {
    expect((await check({ appShortName: 'a'.repeat(12) })).errors).toHaveLength(
      0,
    );
    expect((await check({ appShortName: 'a'.repeat(13) })).errors).toHaveLength(
      1,
    );
  });

  it('recorta espacios antes de contar y vacío o solo espacios → null', async () => {
    const padded = await check({ appShortName: '  Taller  ' });
    expect(padded.dto.appShortName).toBe('Taller');
    expect(
      (await check({ appShortName: `  ${'a'.repeat(12)}  ` })).errors,
    ).toHaveLength(0);
    expect((await check({ appShortName: '' })).dto.appShortName).toBeNull();
    expect((await check({ appShortName: '   ' })).dto.appShortName).toBeNull();
    expect((await check({ appShortName: null })).errors).toHaveLength(0);
  });

  it('rechaza caracteres de control y de formato (saltos de línea, bidi, ancho cero)', async () => {
    for (const bad of ['a\nb', 'a\tb', 'a\u202Eb', 'a\u200Bb', 'a\u0000b'])
      expect((await check({ appShortName: bad })).errors).toHaveLength(1);
    expect((await check({ appShortName: 'Taller Ñoño' })).errors).toHaveLength(
      0,
    );
  });

  it('un número no es texto', async () => {
    expect((await check({ appShortName: 5 })).errors).toHaveLength(1);
  });
});

describe('UpdateTenantSettingsDto', () => {
  it('ya no acepta companyLogoUrl', async () => {
    const dto = plainToInstance(UpdateTenantSettingsDto, {
      companyName: 'Taller',
      companyLogoUrl: 'https://evil.example/x.png',
    });
    await validate(dto, { whitelist: true });
    expect(dto).not.toHaveProperty('companyLogoUrl');
    expect(dto.companyName).toBe('Taller');
  });
});
