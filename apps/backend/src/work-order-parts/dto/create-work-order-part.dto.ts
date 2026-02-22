import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class CreateWorkOrderPartDto {
  @IsString()
  @IsNotEmpty()
  materialId: string;

  @IsInt()
  @Min(1)
  qtyRequested: number;
}
