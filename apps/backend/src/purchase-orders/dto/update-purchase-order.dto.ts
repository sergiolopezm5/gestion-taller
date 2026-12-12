import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
  MaxLength,
} from 'class-validator';
import { PurchaseOrderStatusDto } from './create-purchase-order.dto';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

function transformDecimalInput(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  return String(value);
}

export class UpdatePurchaseOrderLineInputDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  materialId?: string;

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
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  quantity?: string;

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
  @IsString()
  @MaxLength(60)
  supplierReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  oemReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  estimatedReferenceSnapshot?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nameSnapshot?: string;
}

export class UpdatePurchaseOrderDto {
  @IsOptional()
  @IsString()
  supplierId?: string | null;

  @IsOptional()
  @IsString()
  workOrderId?: string | null;

  @IsOptional()
  @IsString()
  vehicleId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  supplierOrderNumber?: string | null;

  @IsOptional()
  @IsEnum(PurchaseOrderStatusDto)
  status?: PurchaseOrderStatusDto;

  @IsOptional()
  @IsBoolean()
  confirm?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @IsString()
  orderedAt?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdatePurchaseOrderLineInputDto)
  lines?: UpdatePurchaseOrderLineInputDto[];
}
