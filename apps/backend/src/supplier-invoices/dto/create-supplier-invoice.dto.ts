import { IsString } from 'class-validator';

export class CreateSupplierInvoiceDto {
  @IsString()
  supplierId: string;

  @IsString()
  invoiceNumber: string;

  @IsString()
  invoiceDate: string;
}
