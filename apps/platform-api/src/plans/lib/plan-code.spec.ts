import { PLAN_CODE_REGEX } from './plan-code';

describe('código de plan', () => {
  it.each(['BASE', 'COMPLETO', 'A1', 'PRO_2', 'X'.repeat(32), '12', '__'])(
    'acepta %s',
    (code) => expect(PLAN_CODE_REGEX.test(code)).toBe(true),
  );

  it.each([
    '',
    'A',
    'X'.repeat(33),
    'base',
    'Base',
    'PLAN-1',
    'PLAN 1',
    'PLÁN',
    'PLAN\n',
    '<B>',
    ' BASE',
    'BASE ',
  ])('rechaza %j', (code) => expect(PLAN_CODE_REGEX.test(code)).toBe(false));
});
