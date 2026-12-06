import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateWorkOrderColumnDto } from './update-work-order-column.dto';

const errorsFor = (value: unknown) =>
  validate(
    plainToInstance(UpdateWorkOrderColumnDto, { alertAfterMinutes: value }),
    {
      whitelist: true,
    },
  );

describe('UpdateWorkOrderColumnDto.alertAfterMinutes', () => {
  it.each([5, 60, 86400, null])('acepta %p', async (value) => {
    expect(await errorsFor(value)).toHaveLength(0);
  });

  it.each([4, 86401, 5.5, 'abc'])('rechaza %p', async (value) => {
    expect(await errorsFor(value)).toHaveLength(1);
  });

  it('conserva null tras plainToInstance', () => {
    const dto = plainToInstance(UpdateWorkOrderColumnDto, {
      alertAfterMinutes: null,
    });
    expect(dto.alertAfterMinutes).toBeNull();
  });

  it('es opcional', async () => {
    expect(
      await validate(plainToInstance(UpdateWorkOrderColumnDto, {})),
    ).toHaveLength(0);
  });
});
