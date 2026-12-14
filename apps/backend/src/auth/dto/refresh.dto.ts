import { IsBoolean, IsOptional } from 'class-validator';

export class RefreshDto {
  /**
   * La declara el cliente si se ve como app instalada (T-0075, D-436): sube la familia a
   * SESSION_APP_TTL y nunca la baja. No da nada que el login no dé ya con `isApp` (D-360).
   */
  @IsOptional()
  @IsBoolean()
  isApp?: boolean;
}
