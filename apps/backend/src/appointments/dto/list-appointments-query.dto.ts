import { Matches } from 'class-validator';
import { DATE_ONLY_REGEX } from '../../schedule/schedule-time.util';

export class ListAppointmentsQueryDto {
  @Matches(DATE_ONLY_REGEX, { message: 'from must be in YYYY-MM-DD format' })
  from: string;

  @Matches(DATE_ONLY_REGEX, { message: 'to must be in YYYY-MM-DD format' })
  to: string;
}

