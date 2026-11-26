import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Text } from '../validators/text';

/** Motivo obligatorio de un cambio de estado; queda auditado. */
export class ReasonDto {
  @Text({ min: 3, max: 500 })
  reason: string;
}

/** Suspender, reactivar o dar de baja una instancia. */
export class TransitionDto extends ReasonDto {
  /** Solo la instancia SaaS: hay que escribir su nombre para confirmar suspender o dar de baja. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  confirmName?: string;
}
