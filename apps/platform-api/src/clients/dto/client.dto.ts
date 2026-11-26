import { IsEnum, IsOptional } from 'class-validator';
import { ClientStatus } from '@prisma/client';
import { SearchPaginationDto } from '../../common/dto/pagination.dto';
import { EmailText, Text } from '../../common/validators/text';

export class CreateClientDto {
  @Text({ max: 120 })
  name: string;

  @Text({ max: 30, optional: true })
  taxId?: string | null;

  @Text({ max: 120, optional: true })
  contactName?: string | null;

  @EmailText({ optional: true })
  contactEmail?: string | null;

  @Text({ max: 30, optional: true })
  contactPhone?: string | null;

  @Text({ max: 2000, optional: true, multiline: true })
  notes?: string | null;
}

/** Todo opcional: lo que no llega no se toca; `null` o texto vacío borra el campo. */
export class UpdateClientDto {
  @Text({ max: 120, omittable: true })
  name?: string;

  @Text({ max: 30, optional: true })
  taxId?: string | null;

  @Text({ max: 120, optional: true })
  contactName?: string | null;

  @EmailText({ optional: true })
  contactEmail?: string | null;

  @Text({ max: 30, optional: true })
  contactPhone?: string | null;

  @Text({ max: 2000, optional: true, multiline: true })
  notes?: string | null;
}

export class ListClientsDto extends SearchPaginationDto {
  @IsOptional()
  @IsEnum(ClientStatus)
  status?: ClientStatus;
}
