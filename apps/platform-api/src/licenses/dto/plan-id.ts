import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsOptional, IsUUID } from 'class-validator';

/**
 * `planId` opcional de las altas (dedicada, taller de la SaaS, asignación de un adoptado).
 * Se pasa a minúsculas para comparar con el id guardado y con el del plan predeterminado.
 */
export function OptionalPlanId() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
    ),
    IsOptional(),
    IsUUID(),
  );
}
