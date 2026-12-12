import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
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

export enum SupplierRectificationTypeDto {
  TOTAL = 'TOTAL',
  PARTIAL = 'PARTIAL',
}

export class CreateSupplierRectificationInvoiceLineDto {
  @IsOptional()
  @IsString()
  supplierInvoiceLineId?: string;

  @IsOptional()
  @IsString()
  supplierReturnLineId?: string;

  @IsOptional()
  @IsString()
  materialId?: string;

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
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  totalNet?: string;

  @IsString()
  @MaxLength(200)
  nameSnapshot: string;
}

export class CreateSupplierRectificationInvoiceDto {
  @IsString()
  supplierId: string;

  @IsString()
  supplierInvoiceId: string;

  @IsOptional()
  @IsString()
  supplierReturnId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  internalNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  supplierRectificationNumber?: string;

  @IsOptional()
  @IsEnum(SupplierRectificationTypeDto)
  type?: SupplierRectificationTypeDto;

  @IsString()
  invoiceDate: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  totalNet?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  totalTax?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  totalGross?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSupplierRectificationInvoiceLineDto)
  lines?: CreateSupplierRectificationInvoiceLineDto[];
}
