import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

/** Limpieza masiva: qué se borra y cómo. Clientes y vehículos nunca se tocan. */
export class PurgeDataDto {
  @IsBoolean()
  appointments!: boolean;

  @IsBoolean()
  workOrders!: boolean;

  @IsBoolean()
  documents!: boolean;

  /** Deshacer el stock que movieron las OT y documentos borrados. */
  @IsOptional()
  @IsBoolean()
  revertStock?: boolean;

  /** Volver a empezar la numeración de lo que se borra. */
  @IsOptional()
  @IsBoolean()
  resetNumbering?: boolean;

  /** Hay que escribir la palabra de confirmación. */
  @IsString()
  @MaxLength(20)
  confirmation!: string;
}
