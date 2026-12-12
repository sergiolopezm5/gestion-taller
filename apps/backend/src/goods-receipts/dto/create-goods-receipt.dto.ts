import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
  MaxLength,
} from 'class-validator';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

function transformDecimalInput(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  return String(value);
}

export class CreateGoodsReceiptLineDto {
  @IsOptional()
  @IsString()
  purchaseOrderLineId?: string;

  @IsOptional()
  @IsString()
  purchaseRequestLineId?: string;

  @IsOptional()
  @IsString()
  workOrderId?: string;

  @IsOptional()
  @IsString()
  vehicleId?: string;

  @IsOptional()
  @IsString()
  materialId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  materialName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  materialBrand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  materialUnit?: string;

  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  quantity: string;

  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  unitCost: string;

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
  @MaxLength(60)
  supplierReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  oemReferenceSnapshot?: string;

  @IsString()
  @MaxLength(200)
  nameSnapshot: string;

  @IsOptional()
  @IsBoolean()
  isUnexpected?: boolean;
}

export class CreateGoodsReceiptDto {
  @IsOptional()
  @IsString()
  supplierId?: string;

  @IsOptional()
  @IsString()
  purchaseOrderId?: string;

  @IsOptional()
  @IsString()
  workOrderId?: string;

  @IsOptional()
  @IsString()
  vehicleId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  internalNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  supplierDeliveryNoteNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  receiptNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  confirm?: boolean;

  @IsString()
  receivedAt: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateGoodsReceiptLineDto)
  lines: CreateGoodsReceiptLineDto[];
}
