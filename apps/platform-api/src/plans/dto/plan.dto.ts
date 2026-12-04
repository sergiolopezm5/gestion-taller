import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { FEATURES } from '../../licensing/lib/features';
import { Text } from '../../common/validators/text';
import {
  MAX_PLAN_LIMIT,
  PLAN_CODE_MESSAGE,
  PLAN_CODE_REGEX,
} from '../lib/plan-code';

/** Se normaliza a mayúsculas antes de validar, como el resto de textos de entrada. */
const UpperTrim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  );

export class CreatePlanDto {
  @UpperTrim()
  @Matches(PLAN_CODE_REGEX, { message: PLAN_CODE_MESSAGE })
  code: string;

  @Text({ max: 80 })
  name: string;

  /** Subconjunto del catálogo, sin repetidos. */
  @IsArray()
  @ArrayMaxSize(FEATURES.length)
  @ArrayUnique()
  @IsIn(FEATURES, {
    each: true,
    message: `Cada feature debe ser una de: ${FEATURES.join(', ')}.`,
  })
  features: string[];

  /** Vacío o ausente = sin límite. No se aplica hasta T-0014. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PLAN_LIMIT)
  maxUsers?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PLAN_LIMIT)
  maxTenants?: number | null;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

/** El código no se puede cambiar. `null` en un límite lo deja sin límite. */
export class UpdatePlanDto {
  @Text({ max: 80, omittable: true })
  name?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(FEATURES.length)
  @ArrayUnique()
  @IsIn(FEATURES, {
    each: true,
    message: `Cada feature debe ser una de: ${FEATURES.join(', ')}.`,
  })
  features?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PLAN_LIMIT)
  maxUsers?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PLAN_LIMIT)
  maxTenants?: number | null;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
