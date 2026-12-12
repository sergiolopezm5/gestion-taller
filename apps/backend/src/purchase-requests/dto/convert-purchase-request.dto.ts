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
  @MaxLength(60)
  supplierReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  oemReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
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
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  confirmPurchaseOrder?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConvertPurchaseRequestLineDto)
  lines: ConvertPurchaseRequestLineDto[];
}
