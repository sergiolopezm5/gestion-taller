import { PushKind } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  ValidateNested,
} from 'class-validator';

export class PushPreferenceItemDto {
  @IsEnum(PushKind)
  kind: PushKind;

  @IsBoolean()
  enabled: boolean;
}

export class UpdatePushPreferencesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => PushPreferenceItemDto)
  items: PushPreferenceItemDto[];
}
