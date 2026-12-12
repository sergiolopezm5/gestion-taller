import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class ConnectIcloudDto {
  @IsEmail()
  @MaxLength(254)
  username: string;

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  appSpecificPassword: string;
}
