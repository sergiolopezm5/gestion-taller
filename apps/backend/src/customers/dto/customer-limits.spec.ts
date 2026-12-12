import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateCustomerDto } from './create-customer.dto';
import { UpdateCustomerDto } from './update-customer.dto';

const LIMITS: Record<string, number> = {
  name: 200,
  companyName: 200,
  nif: 20,
  phone: 50,
  phone2: 50,
  email: 254,
  address: 300,
  city: 100,
  province: 100,
  postalCode: 20,
  country: 60,
  notes: 2000,
};

function fieldsWithErrors(cls: new () => object, data: object): string[] {
  return validateSync(plainToInstance(cls, data)).map((e) => e.property);
}

describe.each([
  ['CreateCustomerDto', CreateCustomerDto],
  ['UpdateCustomerDto', UpdateCustomerDto],
])('%s límites de longitud', (_n, cls) => {
  it.each(Object.entries(LIMITS))(
    '%s: válido en %i e inválido al pasarlo',
    (field, max) => {
      // email se comprueba solo por longitud: construimos uno válido del tamaño exacto
      const make = (len: number) =>
        field === 'email'
          ? `${'a'.repeat(len - 6)}@b.com`.slice(0, len)
          : 'a'.repeat(len);
      const base = { name: 'Cliente' };
      if (field !== 'email') {
        expect(fieldsWithErrors(cls, { ...base, [field]: make(max) })).toEqual(
          [],
        );
      }
      expect(
        fieldsWithErrors(cls, { ...base, [field]: make(max + 1) }),
      ).toContain(field);
    },
  );
});
