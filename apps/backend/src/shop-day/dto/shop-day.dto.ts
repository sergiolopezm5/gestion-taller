import { IsBoolean, IsIn, IsOptional, Matches } from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ShopDayQueryDto {
  @IsOptional()
  @Matches(DATE, { message: 'date debe tener formato AAAA-MM-DD' })
  date?: string;

  /** Sin fecha: 'today' (hoy, por defecto) o 'work' (hoy o, si está cerrado, el próximo día abierto). */
  @IsOptional()
  @IsIn(['today', 'work'])
  anchor?: 'today' | 'work';
}

export class AutoPlanDto {
  @Matches(DATE, { message: 'date debe tener formato AAAA-MM-DD' })
  date!: string;

  /** false = solo propuesta (previsualizar). */
  @IsOptional()
  @IsBoolean()
  apply?: boolean;

  /** Incluir trabajo pendiente sin fecha. */
  @IsOptional()
  @IsBoolean()
  includeBacklog?: boolean;
}

export class SetJobDoneDto {
  @IsBoolean()
  done!: boolean;
}
