import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
  MaxLength,
} from 'class-validator';
import { CreateSupplierInvoiceLineDto } from './create-supplier-invoice.dto';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

export class UpdateSupplierInvoiceDto {
  @IsOptional()
  @IsString()
  supplierId?: string;

  @IsOptional()
  @IsString()
  workOrderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  invoiceNumber?: string;

  @IsOptional()
  @IsString()
  invoiceDate?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  totalNet?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  totalTax?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  totalGross?: string;

  @IsOptional()
  @IsBoolean()
  applyStock?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  goodsReceiptIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSupplierInvoiceLineDto)
  lines?: CreateSupplierInvoiceLineDto[];
}
