import { IsOptional, Matches } from 'class-validator';

export class ListSubscriptionsQueryDto {
  /** sha256 (hex) del endpoint de este navegador, para marcar `current`. */
  @IsOptional()
  @Matches(/^[a-fA-F0-9]{64}$/, { message: 'endpointHash no es válido' })
  endpointHash?: string;
}
