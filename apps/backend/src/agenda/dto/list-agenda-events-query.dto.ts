import { Matches } from 'class-validator';

export class ListAgendaEventsQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}/, {
    message: 'from debe empezar por AAAA-MM-DD',
  })
  from: string;

  @Matches(/^\d{4}-\d{2}-\d{2}/, { message: 'to debe empezar por AAAA-MM-DD' })
  to: string;
}
