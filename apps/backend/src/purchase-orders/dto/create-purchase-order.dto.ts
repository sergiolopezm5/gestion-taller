import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

function transformDecimalInput(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  return String(value);
}

export enum PurchaseOrderStatusDto {
  DRAFT = 'DRAFT',
  CONFIRMED = 'CONFIRMED',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
}

export class PurchaseOrderLineInputDto {
  @IsOptional()
  @IsString()
  materialId?: string;

  @IsOptional()
  @IsString()
  purchaseRequestLineId?: string;

  @IsOptional()
  @IsString()
  workOrderId?: string;

  @IsOptional()
  @IsString()
  vehicleId?: string;

  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  quantity: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  unitCost?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  supplierDiscountPercent?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  supplierTaxPercent?: string;

  @IsOptional()
  @IsString()
  supplierReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  oemReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  estimatedReferenceSnapshot?: string;

  @IsString()
  nameSnapshot: string;
}

export class CreatePurchaseOrderDto {
  @IsOptional()
  @IsString()
  supplierId?: string;

  @IsOptional()
  @IsString()
  workOrderId?: string;

  @IsOptional()
  @IsString()
  vehicleId?: string;

  @IsOptional()
  @IsString()
  internalNumber?: string;

  @IsOptional()
  @IsString()
  supplierOrderNumber?: string;

  @IsOptional()
  @IsEnum(PurchaseOrderStatusDto)
  status?: PurchaseOrderStatusDto;

  @IsOptional()
  @IsBoolean()
  confirm?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  orderedAt?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderLineInputDto)
  lines: PurchaseOrderLineInputDto[];
}
