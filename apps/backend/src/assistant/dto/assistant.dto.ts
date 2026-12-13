import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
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
import { ASSISTANT_UNITS, PHONE_SHAPE } from '../lib/assistant-actions.parser';
import { ASSISTANT_LIMITS } from '../lib/assistant-limits';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';

/** Tope de `page` (con `pageSize` ≤ 50 acota el `skip` de la consulta). */
const MAX_PAGE = 1000;
/** Mismo criterio que el teléfono dictado (`PHONE_SHAPE`, 6 cifras o más); vacío lo borra. */
const PATCH_PHONE = new RegExp(
  `^(?:|(?=(?:\\D*\\d){6})${PHONE_SHAPE.source.slice(1, -1)})$`,
);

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
  @Max(MAX_PAGE)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ASSISTANT_LIMITS.MAX_PAGE_SIZE)
  pageSize?: number;
}

const SINGLE_LINE = /^[^\r\n]+$/;
const RATE_FORMAT = /^\d{1,4}(\.\d{1,2})?$/;
const SERVICE_ID_OR_NONE =
  /^(none|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;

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

  // ---- CLOCK_START
  /** Notas del fichaje; vacío las borra. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  // ---- ADD_LABOR / ADD_MATERIAL
  /** UUID del trabajo; en ADD_MATERIAL también `'none'` (sin trabajo concreto). */
  @IsOptional()
  @Matches(SERVICE_ID_OR_NONE)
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

  /** Tarifa (€/h) con punto decimal, de 0 a 9999.99; null = sin tarifa. */
  @IsOptional()
  @Matches(RATE_FORMAT)
  rateSnapshot?: string | null;

  /** Nota de la línea de mano de obra; vacía la borra. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(/^[^\r\n]*$/)
  note?: string;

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
  unit?: string; // solo en placeholders: los de inventario van en la unidad del catálogo

  // ---- CREATE_WORK_ORDER
  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  /** Matrícula sin vehículo dado de alta (2 a 20 caracteres); excluye a `vehicleId`. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  @Matches(SINGLE_LINE)
  vehiclePlateText?: string;

  /** Marca y modelo del vehículo temporal (solo sin vehículo); vacío los borra. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  @IsSingleLineText()
  vehicleBrandText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  @IsSingleLineText()
  vehicleModelText?: string;

  /** Contacto temporal (solo sin vehículo); vacío lo borra. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(/^[^\r\n]*$/)
  customerContactName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(PATCH_PHONE, { message: 'El teléfono de contacto no es válido' })
  customerContactPhone?: string;

  /** Sin trabajos (`[]`) es válido: el backend crea el «Servicio» de 0 minutos. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PatchJobDto)
  jobs?: PatchJobDto[];

  // ---- CREATE_APPOINTMENT (también admite vehicleId, vehiclePlateText, contacto y jobs)
  /**
   * Hueco propuesto: id sintético `startAtISO|mechanicId|bayId`, o `AAAA-MM-DD|mechanicId|` para
   * «sin hora» (se verifica en el servicio).
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slotId?: string;

  /** «Otra hora»: ISO 8601 con zona; no puede estar en el pasado. */
  @IsOptional()
  @IsDateString()
  startAt?: string;

  /** «Sin hora»: día `AAAA-MM-DD` (no pasado). Excluye a `slotId` y `startAt`. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduledDate debe tener formato AAAA-MM-DD',
  })
  scheduledDate?: string;

  /** Mecánico de la cita (id del taller); `null` = sin mecánico. */
  @IsOptional()
  @IsUUID()
  mechanicId?: string | null;

  // ---- Acciones sobre citas existentes
  /** Cita elegida entre las candidatas (se verifica contra el tenant y las candidatas). */
  @IsOptional()
  @IsUUID()
  appointmentId?: string;

  /** Estado que se pone a la cita (solo estos tres; otro valor → 400). */
  @IsOptional()
  @IsIn(['CANCELLED', 'NO_SHOW', 'SCHEDULED'])
  newStatus?: string;

  /** `true` vuelve a pedir huecos a la capacidad. */
  @IsOptional()
  @IsBoolean()
  refreshSlots?: boolean;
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

/** Búsqueda de OT o vehículos para las dudas del asistente: texto libre y paginación corta. */
export class LookupQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  pageSize?: number;
}
