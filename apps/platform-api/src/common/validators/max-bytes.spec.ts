import { validate } from 'class-validator';
import { MaxPasswordBytes } from './max-bytes';

class Dto {
  @MaxPasswordBytes()
  password: string;
}

const check = async (password: string) => {
  const dto = new Dto();
  dto.password = password;
  return (await validate(dto)).length;
};

describe('MaxPasswordBytes', () => {
  it('cuenta bytes, no caracteres', async () => {
    expect(await check('a'.repeat(72))).toBe(0);
    expect(await check('a'.repeat(73))).toBe(1);
    expect(await check('ñ'.repeat(36))).toBe(0); // 72 bytes
    expect(await check('ñ'.repeat(37))).toBe(1); // 74 bytes, 37 caracteres
  });
});
