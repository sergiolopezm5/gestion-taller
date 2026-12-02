import { validate } from 'class-validator';
import { UpdateTenantSettingsDto } from './update-tenant-settings.dto';

describe('UpdateTenantSettingsDto', () => {
  it.each([
    ['brandColor', '#2575ff'],
    ['brandColor', '#2575FF'],
    ['ctaColor', '#abcdef'],
    ['ctaColor', '#ABCDEF'],
  ] as const)('accepts a valid %s in #RRGGBB format', async (field, value) => {
    const dto = new UpdateTenantSettingsDto();
    dto[field] = value;

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each([
    ['brandColor', '2575FF'],
    ['brandColor', '#2575F'],
    ['ctaColor', '#2575FFFF'],
    ['ctaColor', '#GG75FF'],
  ] as const)('rejects an invalid %s', async (field, value) => {
    const dto = new UpdateTenantSettingsDto();
    dto[field] = value;

    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe(field);
    expect(errors[0].constraints?.matches).toBeDefined();
  });

  it.each([0, 45, 45.5, 45.25, 9999.99, null])(
    'accepts defaultLaborRate %p',
    async (value) => {
      const dto = new UpdateTenantSettingsDto();
      dto.defaultLaborRate = value;

      await expect(validate(dto)).resolves.toHaveLength(0);
    },
  );

  it.each([-1, 45.123, 10000, Number.NaN])(
    'rejects defaultLaborRate %p',
    async (value) => {
      const dto = new UpdateTenantSettingsDto();
      dto.defaultLaborRate = value;

      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('defaultLaborRate');
    },
  );
});
