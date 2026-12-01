import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AssistantDraftStatus, VoiceSttProvider } from '@prisma/client';
import { ASSISTANT_LIMITS } from '../lib/assistant-limits';

export class CreateDraftDto {
  @IsString()
  @MaxLength(ASSISTANT_LIMITS.MAX_TEXT_LENGTH)
  text: string;

  @IsOptional()
  @IsUUID()
  contextWorkOrderId?: string;
}

export class ListDraftsQueryDto {
  @IsOptional()
  @IsEnum(['mine', 'approval'])
  scope?: 'mine' | 'approval';

  @IsOptional()
  @IsEnum(AssistantDraftStatus)
  status?: AssistantDraftStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ASSISTANT_LIMITS.MAX_PAGE_SIZE)
  pageSize?: number;
}

export class ResolvedPatchDto {
  @IsOptional()
  @IsUUID()
  workOrderId?: string;

  @IsOptional()
  @IsUUID()
  workOrderServiceId?: string;

  @IsOptional()
  @IsUUID()
  workOrderServiceLaborId?: string;

  @IsOptional()
  @IsUUID()
  timeEntryId?: string;
}

export class ActionPatchDto {
  @IsString()
  @MaxLength(20)
  key: string;

  @ValidateNested()
  @Type(() => ResolvedPatchDto)
  resolved: ResolvedPatchDto;
}

export class UpdateDraftDto {
  @IsInt()
  @Min(0)
  revision: number;

  @IsOptional()
  @IsString()
  @MaxLength(ASSISTANT_LIMITS.MAX_TRANSCRIPT_LENGTH)
  transcript?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ASSISTANT_LIMITS.MAX_ACTIONS)
  @ValidateNested({ each: true })
  @Type(() => ActionPatchDto)
  actions?: ActionPatchDto[];
}

export class RejectDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(ASSISTANT_LIMITS.MAX_REASON_LENGTH)
  reason?: string;
}

export class UpdateAssistantSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** null vuelve a "sin elegir" (el efectivo lo decide el plan, D-094). */
  @IsOptional()
  @IsEnum(VoiceSttProvider)
  sttProvider?: VoiceSttProvider | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  sttModel?: string | null;

  /** Cadena vacía o null borra la clave guardada. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string | null;
}
