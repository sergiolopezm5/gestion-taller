import {
  BadRequestException,
  ExecutionContext,
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AppointmentsController } from '../appointments/appointments.controller';
import { CreateAppointmentDto } from '../appointments/dto/create-appointment.dto';
import { UpdateAppointmentDto } from '../appointments/dto/update-appointment.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { SyncWorkSlotsDto, UpdateWorkSlotDto } from './dto/work-slots.dto';
import { WorkSlotsController } from './work-slots.controller';

// El pipe es el mismo que usan los controladores (no hay pipe global).
const pipe = createValidationPipe();
const body = <T>(metatype: new () => T, value: unknown) =>
  pipe.transform(value, { type: 'body', metatype });

const baseCreate = {
  vehiclePlateText: '1234ABC',
  jobs: [{ name: 'Aceite', durationMinutes: 30 }],
};

describe('DTO · body inválido de la cita de día sin hora (400)', () => {
  it('POST /appointments acepta scheduledDate AAAA-MM-DD y lo conserva', async () => {
    const dto = (await body(CreateAppointmentDto, {
      ...baseCreate,
      scheduledDate: '2026-12-07',
    })) as CreateAppointmentDto;
    expect(dto.scheduledDate).toBe('2026-12-07');
  });

  it.each(['07/12/2026', '2026-12-7', '2026-12-07T10:00:00Z', 'mañana', ''])(
    'POST /appointments rechaza scheduledDate %p',
    async (value) => {
      await expect(
        body(CreateAppointmentDto, { ...baseCreate, scheduledDate: value }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('POST /appointments rechaza un scheduledDate que no es texto', async () => {
    await expect(
      body(CreateAppointmentDto, { ...baseCreate, scheduledDate: 20261207 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('slots[].scheduledDate se valida dentro de la cita', async () => {
    const slot = { label: 'A', durationMinutes: 30 };
    const ok = (await body(CreateAppointmentDto, {
      ...baseCreate,
      slots: [{ ...slot, scheduledDate: '2026-12-07' }],
    })) as any;
    expect(ok.slots[0].scheduledDate).toBe('2026-12-07');
    await expect(
      body(CreateAppointmentDto, {
        ...baseCreate,
        slots: [{ ...slot, scheduledDate: 'x' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('PATCH /appointments/:id valida scheduledDate de cada item de slots (null = sin fecha)', async () => {
    const ok = (await body(UpdateAppointmentDto, {
      slots: [
        {
          id: '3f1c1f0e-8f5e-4d55-9a4f-0d3b0b7a1111',
          label: 'A',
          durationMinutes: 30,
          scheduledDate: null,
        },
      ],
    })) as any;
    expect(ok.slots[0].scheduledDate).toBeNull();
    await expect(
      body(UpdateAppointmentDto, {
        slots: [
          { label: 'A', durationMinutes: 30, scheduledDate: '31-12-2026' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('PUT /work-orders/:id/slots (SyncWorkSlotsDto) valida scheduledDate', async () => {
    await expect(
      body(SyncWorkSlotsDto, {
        slots: [{ label: 'A', durationMinutes: 30, scheduledDate: 'x' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('PATCH /work-slots/:id: acepta una fecha, acepta null y rechaza basura', async () => {
    expect(
      (
        (await body(UpdateWorkSlotDto, {
          scheduledDate: '2026-12-09',
        })) as UpdateWorkSlotDto
      ).scheduledDate,
    ).toBe('2026-12-09');
    expect(
      (
        (await body(UpdateWorkSlotDto, {
          scheduledDate: null,
        })) as UpdateWorkSlotDto
      ).scheduledDate,
    ).toBeNull();
    await expect(
      body(UpdateWorkSlotDto, { scheduledDate: '2026-13-45T00' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      body(UpdateWorkSlotDto, { scheduledDate: 5 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('PATCH /work-slots/:id sin scheduledDate no lo inventa (el servicio distingue ausente de null)', async () => {
    const dto = (await body(UpdateWorkSlotDto, {
      mechanicId: '3f1c1f0e-8f5e-4d55-9a4f-0d3b0b7a1111',
    })) as object;
    expect(Object.prototype.hasOwnProperty.call(dto, 'scheduledDate')).toBe(
      false,
    );
  });
});

describe('Roles · rutas de la cita de día sin hora (403)', () => {
  const guard = new RolesGuard(new Reflector());
  const can = (
    controller: { prototype: object },
    handler: string,
    role: Role,
  ) => {
    const ctx = {
      getHandler: () => (controller.prototype as any)[handler],
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    } as unknown as ExecutionContext;
    return guard.canActivate(ctx);
  };

  it.each([
    [WorkSlotsController, 'update'],
    [WorkSlotsController, 'autoPlace'],
    [WorkSlotsController, 'unschedule'],
    [WorkSlotsController, 'split'],
    [AppointmentsController, 'create'],
    [AppointmentsController, 'update'],
  ])('%p.%s: planificadores sí, mecánico no', (controller, handler) => {
    expect(can(controller as any, handler, 'ADMIN')).toBe(true);
    expect(can(controller as any, handler, 'SUPERADMIN')).toBe(true);
    expect(can(controller as any, handler, 'RECEPTIONIST')).toBe(true);
    expect(can(controller as any, handler, 'MECHANIC')).toBe(false);
  });

  it('start lo puede hacer un mecánico (el servicio limita a sus visitas)', () => {
    expect(can(WorkSlotsController as any, 'start', 'MECHANIC')).toBe(true);
  });
});
