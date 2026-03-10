import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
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

export class ConvertPurchaseRequestLineDto {
  @IsString()
  purchaseRequestLineId: string;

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
  @IsString()
  materialId?: string;

  @IsOptional()
  @IsString()
  supplierId?: string;

  @IsOptional()
  @IsString()
  supplierReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  oemReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  nameSnapshot?: string;
}

export class ConvertPurchaseRequestDto {
  @IsOptional()
  @IsString()
  purchaseOrderId?: string;

  @IsOptional()
  @IsString()
  supplierId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  confirmPurchaseOrder?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConvertPurchaseRequestLineDto)
  lines: ConvertPurchaseRequestLineDto[];
}
