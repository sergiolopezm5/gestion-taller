import { Injectable } from '@nestjs/common';

/**
 * @deprecated Los slots de capacidad pregenerados (ScheduleSlot) se han
 * sustituido por el horario semanal y el módulo `capacity`. Este módulo ya no
 * se registra en AppModule y puede eliminarse.
 */
@Injectable()
export class ScheduleService {}
