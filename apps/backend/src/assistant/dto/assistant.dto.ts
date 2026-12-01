import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AssistantDraftStatus, VoiceSttProvider } from '@prisma/client';
import { ASSISTANT_UNITS } from '../lib/assistant-actions.parser';
import { ASSISTANT_LIMITS } from '../lib/assistant-limits';

/**
 * JSON `{ text, contextWorkOrderId? }` o `multipart/form-data` con el campo de fichero `audio`
 * y `contextWorkOrderId?` (el multipart no lleva `text`). Que haya texto o audio lo comprueba
 * el servicio, que es quien conoce el fichero.
 */
export class CreateDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(ASSISTANT_LIMITS.MAX_TEXT_LENGTH)
  text?: string;

  @IsOptional()
  @IsUUID()
  contextWorkOrderId?: string;

  /** Origen del texto: dictado del navegador o escrito. Con audio el servidor fija VOICE_CLOUD. */
  @IsOptional()
  @IsIn(['TEXT', 'VOICE_BROWSER'])
  source?: 'TEXT' | 'VOICE_BROWSER';
}

/** "Volver a hablar": JSON `{ revision, text }` o multipart `audio` + `revision`. */
export class RedictateDraftDto {
  /** En multipart llega como cadena: se convierte antes de validar. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  revision: number;

  @IsOptional()
  @IsString()
  @MaxLength(ASSISTANT_LIMITS.MAX_TEXT_LENGTH)
  text?: string;

  @IsOptional()
  @IsIn(['TEXT', 'VOICE_BROWSER'])
  source?: 'TEXT' | 'VOICE_BROWSER';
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

const SINGLE_LINE = /^[^\r\n]+$/;

export class PatchJobDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  @Matches(SINGLE_LINE)
  name: string;

  @IsInt()
  @Min(1)
  @Max(2400)
  estimatedMinutes: number;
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

  // ---- ADD_LABOR
  @IsOptional()
  @IsUUID()
  serviceId?: string;

  /** Crear un trabajo nuevo con este nombre (una sola línea). */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  @Matches(SINGLE_LINE)
  newServiceName?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2400)
  minutes?: number;

  // ---- ADD_MATERIAL
  @IsOptional()
  @IsUUID()
  inventoryItemId?: string;

  @IsOptional()
  @IsBoolean()
  isPlaceholder?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  @Matches(SINGLE_LINE)
  placeholderLabel?: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  )
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(9999)
  quantity?: number;

  @IsOptional()
  @IsIn(ASSISTANT_UNITS)
  unit?: string;

  // ---- CREATE_WORK_ORDER
  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PatchJobDto)
  jobs?: PatchJobDto[];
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
