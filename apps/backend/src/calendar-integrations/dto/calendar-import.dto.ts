import { AgendaEventType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export const CALENDAR_IMPORT_SOURCES = ['ICLOUD', 'FILE'] as const;
export type CalendarImportSource = (typeof CALENDAR_IMPORT_SOURCES)[number];

export const CALENDAR_IMPORT_KINDS = ['APPOINTMENT', 'EVENT'] as const;
export type CalendarImportKind = (typeof CALENDAR_IMPORT_KINDS)[number];

/** Máximo de filas que se previsualizan o importan de una vez. */
export const CALENDAR_IMPORT_MAX_ROWS = 3000;

export class CalendarImportPreviewDto {
  @IsIn(CALENDAR_IMPORT_SOURCES)
  source!: CalendarImportSource;

  /** Calendarios de iCloud a leer (por defecto, todos los activos). */
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  calendarIds?: string[];

  /** Contenido del archivo .ics exportado (origen FILE). */
  @ValidateIf((dto: CalendarImportPreviewDto) => dto.source === 'FILE')
  @IsString()
  @MaxLength(12_000_000)
  icsText?: string;

  /** Primer día del rango (fecha local del taller). */
  @Matches(DATE_ONLY)
  from!: string;

  /** Último día del rango, incluido. */
  @Matches(DATE_ONLY)
  to!: string;
}

export class CalendarImportRowDto {
  @IsString()
  @MaxLength(600)
  key!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  uid?: string;

  @IsIn(CALENDAR_IMPORT_KINDS)
  kind!: CalendarImportKind;

  @IsString()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string | null;

  @IsDateString()
  startAt!: string;

  @IsDateString()
  endAt!: string;

  @IsBoolean()
  allDay!: boolean;

  /** Ocurrencia de un evento recurrente: el mismo UID con otra hora no es el mismo evento movido. */
  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;

  @IsOptional()
  @IsEnum(AgendaEventType)
  eventType?: AgendaEventType;

  @IsOptional()
  @IsBoolean()
  blocksCapacity?: boolean;

  /** Ausencia de un mecánico concreto. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  userId?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  vehicleId?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  customerId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  plateText?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null;
}

export class CalendarImportApplyDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CALENDAR_IMPORT_MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => CalendarImportRowDto)
  rows!: CalendarImportRowDto[];
}
