import { IsArray, IsString } from 'class-validator';

export class LinkSupplierInvoiceReceiptsDto {
  @IsArray()
  @IsString({ each: true })
  goodsReceiptIds: string[];
}
