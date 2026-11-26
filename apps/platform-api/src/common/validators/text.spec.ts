import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { EmailText, hasControlChars, Text } from './text';

class Sample {
  @Text({ max: 5 })
  name: string;

  @Text({ max: 20, optional: true, multiline: true })
  notes?: string | null;

  @EmailText({ optional: true })
  email?: string | null;
}

const check = (plain: object) => {
  const dto = plainToInstance(Sample, plain);
  return { dto, errors: validateSync(dto).map((e) => e.property) };
};

describe('validadores de texto', () => {
  it('recorta y acota la longitud', () => {
    expect(check({ name: '  ab  ' }).dto.name).toBe('ab');
    expect(check({ name: 'abcdef' }).errors).toEqual(['name']);
    expect(check({ name: '   ' }).errors).toEqual(['name']);
  });

  it('rechaza caracteres de control; los saltos solo en multilínea', () => {
    expect(check({ name: 'a\u0000b' }).errors).toEqual(['name']);
    expect(check({ name: 'a\nb' }).errors).toEqual(['name']);
    expect(check({ name: 'ab', notes: 'a\nb' }).errors).toEqual([]);
    expect(check({ name: 'ab', notes: 'a\u0007' }).errors).toEqual(['notes']);
    expect(hasControlChars('a\u007Fb')).toBe(true);
  });

  it('rechaza C1, anchura cero, bidi y BOM; acepta acentos y emoji', () => {
    for (const ch of [
      '\u0085',
      '\u200B',
      '\u200E',
      '\u2028',
      '\u202E',
      '\u2066',
      '\uFEFF',
    ]) {
      expect(hasControlChars(`a${ch}b`, true)).toBe(true);
    }
    expect(hasControlChars('Taller Peñón · Álava 🚗')).toBe(false);
  });

  it('omittable: ausente no se valida; vacío o null dan error', () => {
    class Patch {
      @Text({ max: 5, omittable: true })
      name?: string;
    }
    const errs = (plain: object) =>
      validateSync(plainToInstance(Patch, plain)).map((e) => e.property);
    expect(errs({})).toEqual([]);
    expect(errs({ name: ' ab ' })).toEqual([]);
    expect(errs({ name: '' })).toEqual(['name']);
    expect(errs({ name: null })).toEqual(['name']);
  });

  it('los opcionales vacíos pasan a null', () => {
    const { dto, errors } = check({ name: 'ab', notes: ' ', email: '' });
    expect(errors).toEqual([]);
    expect(dto.notes).toBeNull();
    expect(dto.email).toBeNull();
  });

  it('normaliza el email', () => {
    expect(check({ name: 'ab', email: ' A@B.ES ' }).dto.email).toBe('a@b.es');
    expect(check({ name: 'ab', email: 'no-email' }).errors).toEqual(['email']);
  });
});
