import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  DEPLOYMENT_ID,
  FEATURES,
  LOWER_UUID,
  HEALTH,
  MAX_ACTIVE_USERS,
  MAX_DISK_MB,
  MAX_TENANTS,
  MODES,
  NONCE,
  SEMVER,
  UPDATE_ERRORS,
  UPDATE_STATES,
  UPDATE_STEPS,
} from './enums';

const MAX_INT32 = 2_147_483_647;
const MAX_EPOCH = 4_102_444_800; // 2100-01-01

export class LastAppliedDto {
  @IsInt()
  @Min(0)
  @Max(MAX_INT32)
  seq: number;

  @IsInt()
  @Min(0)
  @Max(MAX_EPOCH)
  iat: number;
}

export class HealthDto {
  @IsOptional()
  @IsIn(HEALTH)
  backend?: (typeof HEALTH)[number];

  @IsOptional()
  @IsIn(HEALTH)
  db?: (typeof HEALTH)[number];

  @IsOptional()
  @IsIn(HEALTH)
  updater?: (typeof HEALTH)[number];
}

export class BackupDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  @IsISO8601({ strict: true, strictSeparator: true })
  lastOkAt?: string;
}

export class DiskDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_DISK_MB)
  freeMb?: number;
}

export class UpdateReportDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(DEPLOYMENT_ID)
  deploymentId?: string;

  @IsOptional()
  @IsIn(UPDATE_STATES)
  state?: (typeof UPDATE_STATES)[number];

  @IsOptional()
  @IsIn(UPDATE_STEPS)
  step?: (typeof UPDATE_STEPS)[number];

  /** Código de un enum: nunca texto libre. */
  @IsOptional()
  @IsIn(UPDATE_ERRORS)
  error?: (typeof UPDATE_ERRORS)[number];
}

export class TenantReportDto {
  /** uuid en minúsculas (el `platformRef` que devolvió la plataforma). */
  @IsString()
  @MaxLength(36)
  @Matches(LOWER_UUID)
  ref: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ACTIVE_USERS)
  activeUsers?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(FEATURES.length)
  @ArrayUnique()
  @IsIn(FEATURES, { each: true })
  featuresInUse?: (typeof FEATURES)[number][];

  @IsOptional()
  @IsBoolean()
  ownerActivated?: boolean;
}

/** Los campos desconocidos se descartan (whitelist) sin error: compatibilidad hacia delante. */
export class HeartbeatDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  contractVersion?: number;

  @IsString()
  @Matches(NONCE)
  nonce: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  @Matches(SEMVER)
  appVersion?: string;

  @IsOptional()
  @IsIn(MODES)
  mode?: (typeof MODES)[number];

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => LastAppliedDto)
  lastApplied?: LastAppliedDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => HealthDto)
  health?: HealthDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => BackupDto)
  backup?: BackupDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DiskDto)
  disk?: DiskDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateReportDto)
  update?: UpdateReportDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_TENANTS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => TenantReportDto)
  tenants?: TenantReportDto[];
}
