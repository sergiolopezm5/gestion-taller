import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ManagedTenantStatus } from '@prisma/client';
import { SearchPaginationDto } from '../../common/dto/pagination.dto';
import { EmailText, Text } from '../../common/validators/text';
import { OptionalPlanId } from '../../licenses/dto/plan-id';

export class CreateTenantDto {
  @Text({ max: 120 })
  name: string;

  @IsUUID()
  clientId: string;

  /** Email del SUPERADMIN inicial del taller. */
  @EmailText()
  ownerEmail: string;

  /** Plan de la licencia automática; sin él, el predeterminado (si lo hay). */
  @OptionalPlanId()
  planId?: string;
}

/** Solo el nombre: el email del SUPERADMIN no se toca desde aquí (D-036). */
export class UpdateTenantDto {
  @Text({ max: 120 })
  name: string;
}

export class ListTenantsDto extends SearchPaginationDto {
  @IsOptional()
  @IsEnum(ManagedTenantStatus)
  status?: ManagedTenantStatus;
}

/** Asignar un taller adoptado: nombre real y cliente. */
export class AssignTenantDto {
  @Text({ max: 120 })
  name: string;

  @IsUUID()
  clientId: string;

  /** Solo en la SaaS (en una dedicada manda la licencia de la instancia y se ignora). */
  @OptionalPlanId()
  planId?: string;
}
