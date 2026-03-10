import { IsArray, IsEnum, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import {
  CreateSupplierRectificationInvoiceLineDto,
  SupplierRectificationTypeDto,
} from './create-supplier-rectification-invoice.dto';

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
  supplierRectificationNumber?: string | null;

  @IsOptional()
  @IsEnum(SupplierRectificationTypeDto)
  type?: SupplierRectificationTypeDto;

  @IsOptional()
  @IsString()
  invoiceDate?: string;

  @IsOptional()
  @IsString()
  totalNet?: string;

  @IsOptional()
  @IsString()
  totalTax?: string;

  @IsOptional()
  @IsString()
  totalGross?: string;

  @IsOptional()
  @IsString()
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSupplierRectificationInvoiceLineDto)
  lines?: CreateSupplierRectificationInvoiceLineDto[];
}
