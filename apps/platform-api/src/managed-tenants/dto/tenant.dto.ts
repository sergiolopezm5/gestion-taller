import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ManagedTenantStatus } from '@prisma/client';
import { SearchPaginationDto } from '../../common/dto/pagination.dto';
import { EmailText, Text } from '../../common/validators/text';

export class CreateTenantDto {
  @Text({ max: 120 })
  name: string;

  @IsUUID()
  clientId: string;

  /** Email del SUPERADMIN inicial del taller. */
  @EmailText()
  ownerEmail: string;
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
}
