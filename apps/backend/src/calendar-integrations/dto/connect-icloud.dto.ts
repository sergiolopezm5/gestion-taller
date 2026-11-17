import { IsEmail, IsString, MinLength } from 'class-validator';

export class ConnectIcloudDto {
  @IsEmail()
  username: string;

  @IsString()
  @MinLength(8)
  appSpecificPassword: string;
}
