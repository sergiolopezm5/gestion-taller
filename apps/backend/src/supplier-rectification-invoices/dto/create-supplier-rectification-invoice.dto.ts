import { Transform, Type } from 'class-transformer';
import {
  IsArray,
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
  internalNumber?: string;

  @IsOptional()
  @IsString()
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
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSupplierRectificationInvoiceLineDto)
  lines?: CreateSupplierRectificationInvoiceLineDto[];
}
