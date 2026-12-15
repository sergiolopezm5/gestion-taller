import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  registerDecorator,
  ValidationOptions,
} from 'class-validator';
import {
  FLUID_SOURCES,
  FluidProfileSource,
  FluidSourceName,
  IADA_CATEGORIES,
  IadaCategory,
} from '../lib/fluid-profile.types';
import { isSpanishPlate, normalizeFluidPlate } from '../lib/plate';

/** Matrícula española una vez normalizada (se acepta con espacios o guiones). */
export function IsFluidPlate(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isFluidPlate',
      target: object.constructor,
      propertyName,
      options: { message: 'Matrícula no válida', ...options },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          isSpanishPlate(normalizeFluidPlate(value)),
      },
    });
}

const trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class FluidsPlateQueryDto {
  @IsString()
  @MaxLength(15)
  @IsFluidPlate()
  plate!: string;
}

export class LookupFluidsDto {
  @IsString()
  @MaxLength(15)
  @IsFluidPlate()
  plate!: string;

  @IsOptional()
  @IsIn(FLUID_SOURCES)
  source?: FluidSourceName;
}

export class SelectFluidsDto {
  @IsString()
  @MaxLength(15)
  @IsFluidPlate()
  plate!: string;

  @IsIn(FLUID_SOURCES)
  source!: FluidSourceName;

  @trim()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'Identificador no válido' })
  sourceVehicleId!: string;
}

const IADA_ID = /^[A-Za-z0-9]{1,32}$/;
const IADA_ID_MESSAGE = 'Identificador no válido';

/** Turismos (`CARS`, por defecto) o comerciales ligeros < 7,5 t (`LCV`), D-451. */
export class IadaMakesQueryDto {
  @IsOptional()
  @IsIn(IADA_CATEGORIES)
  category?: IadaCategory;
}

export class IadaModelsQueryDto {
  @trim()
  @IsString()
  @Matches(IADA_ID, { message: IADA_ID_MESSAGE })
  makeId!: string;
}

export class IadaTypesQueryDto {
  @trim()
  @IsString()
  @Matches(IADA_ID, { message: IADA_ID_MESSAGE })
  modelId!: string;
}

export class IadaSelectDto {
  @IsString()
  @MaxLength(15)
  @IsFluidPlate()
  plate!: string;

  @trim()
  @IsString()
  @Matches(IADA_ID, { message: IADA_ID_MESSAGE })
  typeId!: string;
}

/** Fuentes de las que puede haber imagen guardada (T-0084). */
export const FLUID_IMAGE_SOURCES = [
  'CASTROL',
  'TOTALENERGIES',
  'IADA',
] as const;

export class FluidImageParamsDto {
  @IsIn(FLUID_IMAGE_SOURCES)
  source!: FluidProfileSource;

  @trim()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,100}$/, { message: 'Identificador no válido' })
  productId!: string;
}
