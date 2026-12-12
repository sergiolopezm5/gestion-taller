import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  ValidateNested,
  MaxLength,
  Matches,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  CreateSupplierRectificationInvoiceLineDto,
  SupplierRectificationTypeDto,
} from './create-supplier-rectification-invoice.dto';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

/** Como en el create, pero `null` se conserva: en el update sirve para borrar el total. */
function transformDecimalInput(value: unknown) {
  if (value === null) return null;
  if (value === undefined || value === '') return undefined;
  return String(value);
}

export class UpdateSupplierRectificationInvoiceDto {
  @IsOptional()
  @IsString()
  supplierId?: string;

  @IsOptional()
  @IsString()
  supplierInvoiceId?: string;

  @IsOptional()
  @IsString()
  supplierReturnId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  supplierRectificationNumber?: string | null;

  @IsOptional()
  @IsEnum(SupplierRectificationTypeDto)
  type?: SupplierRectificationTypeDto;

  @IsOptional()
  @IsString()
  invoiceDate?: string;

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
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSupplierRectificationInvoiceLineDto)
  lines?: CreateSupplierRectificationInvoiceLineDto[];
}
