import { WorkOrderConsentCaptureMethod } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class WorkOrderConsentSignatureDto {
  @IsString()
  signatureImageDataUrl: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  signerName?: string | null;

  @IsOptional()
  @IsDateString()
  signedAt?: string;

  @IsOptional()
  @IsEnum(WorkOrderConsentCaptureMethod)
  captureMethod?: WorkOrderConsentCaptureMethod;

  @IsOptional()
  @IsObject()
  deviceMetadata?: Record<string, unknown> | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  consentTextSnapshot?: string | null;
}
