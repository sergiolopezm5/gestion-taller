import { IsInt, Min } from 'class-validator';

export class ChangeWorkOrderPartQtyDto {
  @IsInt()
  @Min(1)
  qty: number;
}
