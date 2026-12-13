import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateAppointmentDto } from '../../appointments/dto/create-appointment.dto';
import { UpdateAppointmentDto } from '../../appointments/dto/update-appointment.dto';
import { ResolvedPatchDto } from '../../assistant/dto/assistant.dto';
import { CreateWorkOrderDto } from '../../work-orders/dto/create-work-order.dto';
import { UpdateWorkOrderDto } from '../../work-orders/dto/update-work-order.dto';
import { SINGLE_LINE_TEXT } from './single-line-text.validator';

// T-0044: marca y modelo del vehículo temporal acaban en listas, tarjetas, la TV y el PDF de la
// OT. Antes solo tenían `@MaxLength(60)` y aceptaban saltos de línea y caracteres de control.

const DTOS: [string, new () => object][] = [
  ['CreateWorkOrderDto', CreateWorkOrderDto],
  ['UpdateWorkOrderDto', UpdateWorkOrderDto],
  ['CreateAppointmentDto', CreateAppointmentDto],
  ['UpdateAppointmentDto', UpdateAppointmentDto],
  ['ResolvedPatchDto (asistente)', ResolvedPatchDto],
];
const FIELDS = ['vehicleBrandText', 'vehicleModelText'];
const BAD = [
  ['salto de línea', 'Seat\nIbiza'],
  ['retorno de carro', 'Seat\rIbiza'],
  ['tabulador', 'Seat\tIbiza'],
  ['NUL', 'Seat\u0000'],
  ['DEL', 'Seat\u007f'],
  ['control C1', 'Seat\u0085Ibiza'],
];
const GOOD = [
  'Seat',
  'Škoda Octavia 1.6 TDI',
  'Citroën C4 Picasso',
  'Mercedes-Benz Clase A (W176)',
];

function errorsOn(cls: new () => object, field: string, value: unknown) {
  return validateSync(plainToInstance(cls, { [field]: value })).filter(
    (e) => e.property === field,
  );
}

describe('SINGLE_LINE_TEXT', () => {
  it.each(GOOD)('acepta %s', (value) => {
    expect(SINGLE_LINE_TEXT.test(value)).toBe(true);
  });
  it.each(BAD)('rechaza %s', (_name, value) => {
    expect(SINGLE_LINE_TEXT.test(value)).toBe(false);
  });
});

describe.each(DTOS)('%s: marca y modelo en una sola línea', (_name, cls) => {
  describe.each(FIELDS)('%s', (field) => {
    it.each(GOOD)('acepta «%s»', (value) => {
      expect(errorsOn(cls, field, value)).toEqual([]);
    });

    it('acepta la cadena vacía (borra el dato)', () => {
      expect(errorsOn(cls, field, '')).toEqual([]);
    });

    it.each(BAD)('rechaza un %s', (_kind, value) => {
      const errors = errorsOn(cls, field, value);
      expect(errors).toHaveLength(1);
      expect(Object.keys(errors[0].constraints ?? {})).toContain('matches');
    });

    it('la ValidationPipe del controlador responde 400 con el motivo', async () => {
      const pipe = new ValidationPipe({ transform: true, whitelist: true });
      const error = await pipe
        .transform({ [field]: 'Seat\nIbiza' }, { type: 'body', metatype: cls })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      const response = (error as BadRequestException).getResponse() as {
        message: string[];
      };
      expect(response.message).toContain(
        `${field} no admite saltos de línea ni caracteres de control`,
      );
    });
  });
});
