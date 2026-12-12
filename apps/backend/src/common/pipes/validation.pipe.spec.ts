import { BadRequestException } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { createValidationPipe } from './validation.pipe';

class SlotDto {
  @IsString()
  @MaxLength(200)
  label: string;
}

class TestDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsEmail()
  email: string;

  @IsInt()
  @Min(1)
  @Max(10)
  qty: number;

  @IsString()
  @MinLength(3)
  code: string;

  @Matches(/^\d+$/, { message: 'Solo dígitos, por favor' })
  digits: string;

  @Matches(/^\d{2}:\d{2}$/, { message: 'startTime must be in HH:MM format' })
  startTime: string;

  @ValidateNested({ each: true })
  @Type(() => SlotDto)
  @ArrayMaxSize(5)
  slots: SlotDto[];
}

const valid = {
  name: 'a',
  email: 'a@b.es',
  qty: 2,
  code: 'abc',
  digits: '12',
  startTime: '09:00',
  slots: [{ label: 'x' }],
};

async function run(value: unknown) {
  const pipe = createValidationPipe();
  try {
    await pipe.transform(value, { type: 'body', metatype: TestDto });
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).getResponse() as {
      statusCode: number;
      error: string;
      message: string[];
      errors: Array<{ field: string; constraint: string; message: string }>;
    };
  }
  throw new Error('no ha fallado');
}

describe('createValidationPipe', () => {
  it('aplana anidados con ruta de puntos', async () => {
    const r = await run({
      ...valid,
      slots: [{ label: 'x' }, { label: 'y'.repeat(201) }],
    });
    expect(r.errors).toEqual([
      {
        field: 'slots.1.label',
        constraint: 'maxLength',
        message: 'Máximo 200 caracteres',
      },
    ]);
    expect(r.statusCode).toBe(400);
    expect(r.error).toBe('Bad Request');
    expect(r.message).toEqual([
      'slots.1.label must be shorter than or equal to 200 characters',
    ]);
  });

  it('mensajes en español de varios constraints', async () => {
    const r = await run({
      name: '',
      email: 'no',
      qty: 0,
      code: 'a',
      digits: 'x',
      startTime: '9',
      slots: 3,
    });
    const by = Object.fromEntries(
      r.errors.map((e) => [`${e.field}:${e.constraint}`, e.message]),
    );
    expect(by['name:isNotEmpty']).toBe('Obligatorio');
    expect(by['email:isEmail']).toBe('Email no válido');
    expect(by['qty:min']).toBe('Mínimo 1');
    expect(by['code:minLength']).toBe('Mínimo 3 caracteres');
    expect(by['digits:matches']).toBe('Solo dígitos, por favor');
    // Un mensaje propio que nombra el campo (inglés técnico) no se usa bajo el campo.
    expect(by['startTime:matches']).toBe('Formato no válido');
    expect(r.message.length).toBeGreaterThan(0);
  });

  it('Max y tipos', async () => {
    const r = await run({ ...valid, qty: 11, name: 5 });
    const by = Object.fromEntries(
      r.errors.map((e) => [`${e.field}:${e.constraint}`, e.message]),
    );
    expect(by['qty:max']).toBe('Máximo 10');
    expect(by['name:isString']).toBe('Debe ser texto');
  });

  it('whitelist quita propiedades no declaradas y transform convierte', async () => {
    const pipe = createValidationPipe();
    const out = (await pipe.transform(
      { ...valid, extra: 'x' },
      { type: 'body', metatype: TestDto },
    )) as TestDto;
    expect(out).toBeInstanceOf(TestDto);
    expect(out.slots[0]).toBeInstanceOf(SlotDto);
    expect((out as unknown as Record<string, unknown>).extra).toBeUndefined();
  });
});
