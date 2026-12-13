import { IsEnum, IsString, MaxLength, ValidateIf } from 'class-validator';

export enum WorkOrderTagAction {
  ADD = 'ADD',
  REMOVE = 'REMOVE',
}

export enum WorkOrderTagColorKey {
  SLATE = 'slate',
  GRAY = 'gray',
  RED = 'red',
  ORANGE = 'orange',
  AMBER = 'amber',
  GREEN = 'green',
  TEAL = 'teal',
  BLUE = 'blue',
  INDIGO = 'indigo',
  ROSE = 'rose',
}

export class UpdateWorkOrderTagsDto {
  @IsEnum(WorkOrderTagAction)
  action: WorkOrderTagAction;

  @IsString()
  @MaxLength(50)
  tag: string;

  @ValidateIf(
    (value: UpdateWorkOrderTagsDto) => value.action === WorkOrderTagAction.ADD,
  )
  @IsEnum(WorkOrderTagColorKey)
  colorKey?: WorkOrderTagColorKey;
}
