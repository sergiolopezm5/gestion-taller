import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describeApplyError, GENERIC_APPLY_ERROR } from './apply-error';

describe('describeApplyError', () => {
  it.each([
    [
      new ForbiddenException('Mechanic may only start an assigned labor'),
      'Solo puedes fichar en una labor asignada a ti',
    ],
    [
      new ConflictException('Closed labor cannot be started'),
      'Esa labor ya está cerrada',
    ],
    [new NotFoundException('Work order not found'), 'La OT ya no existe'],
    [
      new BadRequestException('Entry already stopped'),
      'Ese fichaje ya estaba parado',
    ],
    [
      new ConflictException('La orden está facturada y no se puede modificar'),
      'La orden está facturada y no se puede modificar',
    ],
  ])('mapea %#', (error, expected) => {
    expect(describeApplyError(error)).toBe(expected);
  });

  it('usa un mensaje genérico para lo desconocido', () => {
    expect(describeApplyError(new BadRequestException('something odd'))).toBe(
      GENERIC_APPLY_ERROR,
    );
    expect(describeApplyError(new Error('boom con datos internos'))).toBe(
      GENERIC_APPLY_ERROR,
    );
    expect(describeApplyError('x')).toBe(GENERIC_APPLY_ERROR);
  });
});
