import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { InstanceStatus, InstanceType } from '@prisma/client';
import { SearchPaginationDto } from '../../common/dto/pagination.dto';
import { Text } from '../../common/validators/text';
import { OptionalPlanId } from '../../licenses/dto/plan-id';
import { isValidTimezone, isValidUpdateWindow } from '../lib/settings';

@ValidatorConstraint({ name: 'ianaTimezone' })
class IanaTimezone implements ValidatorConstraintInterface {
  validate = isValidTimezone;
  defaultMessage = () => 'La zona horaria no es válida (formato IANA).';
}

@ValidatorConstraint({ name: 'updateWindow' })
class UpdateWindow implements ValidatorConstraintInterface {
  validate = isValidUpdateWindow;
  defaultMessage = () =>
    'La ventana debe tener el formato HH:MM-HH:MM con inicio distinto de fin.';
}

export class InstanceSettingsDto {
  @IsOptional()
  @Validate(IanaTimezone)
  timezone?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  updateDeadlineDays?: number;

  @IsOptional()
  @Validate(UpdateWindow)
  updateWindow?: string;
}

export class CreateDedicatedInstanceDto extends InstanceSettingsDto {
  @Text({ max: 120 })
  name: string;

  @IsUUID()
  clientId: string;

  /** Plan de la licencia automática; sin él, el predeterminado (si lo hay). */
  @OptionalPlanId()
  planId?: string;
}

export class CreateSaasInstanceDto extends InstanceSettingsDto {
  @Text({ max: 120 })
  name: string;
}

export class UpdateInstanceDto extends InstanceSettingsDto {
  @Text({ max: 120, omittable: true })
  name?: string;
}

export class ListInstancesDto extends SearchPaginationDto {
  @IsOptional()
  @IsEnum(InstanceStatus)
  status?: InstanceStatus;

  @IsOptional()
  @IsEnum(InstanceType)
  type?: InstanceType;

  @IsOptional()
  @IsUUID()
  clientId?: string;
}

export class ListAlertsDto {
  /** `true` = abiertas, `false` = resueltas; sin valor, todas. */
  @IsOptional()
  @IsIn(['true', 'false'])
  open?: 'true' | 'false';
}
