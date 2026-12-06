import { Type } from 'class-transformer';
import {
  IsDefined,
  IsObject,
  IsString,
  IsUrl,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PUSH_ENDPOINT_MAX } from '../lib/push-endpoint';
import { IsAuthSecret, IsP256dhKey } from './push-keys.validators';

export class PushKeysDto {
  @IsString()
  @IsP256dhKey()
  p256dh: string;

  @IsString()
  @IsAuthSecret()
  auth: string;
}

export class SubscribePushDto {
  @IsString()
  @MaxLength(PUSH_ENDPOINT_MAX)
  @IsUrl(
    { protocols: ['https'], require_protocol: true },
    { message: 'El endpoint debe ser una URL https' },
  )
  endpoint: string;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;
}

export class UnsubscribePushDto {
  @IsString()
  @MaxLength(PUSH_ENDPOINT_MAX)
  endpoint: string;
}
