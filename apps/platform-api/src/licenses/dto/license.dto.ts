import { Transform } from 'class-transformer';
import { IsObject, IsUUID } from 'class-validator';
import { Text } from '../../common/validators/text';

/** Crea o actualiza la licencia: sustituye el plan y las sobrescrituras. */
export class PutLicenseDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsUUID()
  planId: string;

  /** `{ feature: true|false }`; `{}` hereda todo del plan. Se valida contra el catálogo en el servicio. */
  @IsObject()
  featureOverrides: Record<string, unknown>;

  @Text({ min: 3, max: 500 })
  reason: string;
}
