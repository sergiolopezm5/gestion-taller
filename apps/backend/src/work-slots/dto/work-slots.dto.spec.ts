import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';
import {
  SlotSyncItemDto,
  SyncWorkSlotsDto,
  UpdateWorkSlotDto,
  WorkSlotInputDto,
} from './work-slots.dto';

async function errors(cls: any, body: unknown) {
  return validate(plainToInstance(cls, body) as object, { whitelist: true });
}

/** Restricciones de todos los niveles (incluidas las anidadas). */
function constraintsOf(list: ValidationError[]): string[] {
  return list.flatMap((error) => [
    ...Object.keys(error.constraints ?? {}),
    ...constraintsOf(error.children ?? []),
  ]);
}

const label = (length: number) => 'a'.repeat(length);

describe('WorkSlot label: hasta 200 caracteres (D-363, T-0057)', () => {
  it.each([
    ['WorkSlotInputDto', WorkSlotInputDto],
    ['SlotSyncItemDto', SlotSyncItemDto],
  ])('%s: 200 válido, 201 inválido', async (_name, cls) => {
    expect(
      await errors(cls, { label: label(200), durationMinutes: 60 }),
    ).toEqual([]);
    const tooLong = await errors(cls, {
      label: label(201),
      durationMinutes: 60,
    });
    expect(constraintsOf(tooLong)).toContain('maxLength');
  });

  it('UpdateWorkSlotDto: 200 válido, 201 inválido', async () => {
    expect(await errors(UpdateWorkSlotDto, { label: label(200) })).toEqual([]);
    expect(
      constraintsOf(await errors(UpdateWorkSlotDto, { label: label(201) })),
    ).toContain('maxLength');
  });

  it('sync de una cita: la primera visita con un título de 200 ya no da «slots.0.label»', async () => {
    const body = {
      slots: [
        { label: label(200), durationMinutes: 60, scheduledDate: '2026-12-15' },
      ],
    };
    expect(await errors(SyncWorkSlotsDto, body)).toEqual([]);
    const tooLong = await errors(SyncWorkSlotsDto, {
      slots: [{ label: label(201), durationMinutes: 60 }],
    });
    expect(constraintsOf(tooLong)).toContain('maxLength');
  });
});
