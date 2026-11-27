import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ACTIVE_USERS, MAX_TENANTS, SEMVER } from './enums';

export class AdoptTenantDto {
  /** uuid v4 en minúsculas generado por la instancia (nunca su tenantId local). */
  @IsString()
  @MaxLength(36)
  @Matches(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  )
  adoptionId: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ACTIVE_USERS)
  activeUsers?: number;
}

/** Los campos desconocidos se descartan (whitelist) sin error: compatibilidad hacia delante. */
export class RegisterDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  contractVersion?: number;

  /** Sin forma fija a propósito: un token mal formado da el mismo 401 que uno incorrecto. */
  @IsString()
  @MaxLength(256)
  registrationToken: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  @Matches(SEMVER)
  appVersion?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_TENANTS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AdoptTenantDto)
  tenants?: AdoptTenantDto[];
}

export class RotateKeyDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  contractVersion?: number;
}
