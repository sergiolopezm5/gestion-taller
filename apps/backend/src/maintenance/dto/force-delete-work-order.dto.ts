import { IsBoolean } from 'class-validator';

export class ForceDeleteWorkOrderDto {
  /** true: borra también sus documentos de compra; false: se conservan sin el vínculo. */
  @IsBoolean()
  deleteDocuments!: boolean;
}
