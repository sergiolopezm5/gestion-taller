import { isValidTimezone, isValidUpdateWindow } from './settings';

describe('ajustes de instancia', () => {
  it('valida zonas horarias IANA', () => {
    expect(isValidTimezone('Europe/Madrid')).toBe(true);
    expect(isValidTimezone('America/Argentina/Buenos_Aires')).toBe(true);
    expect(isValidTimezone('UTC')).toBe(true);
    expect(isValidTimezone('Mars/Olympus')).toBe(false);
    expect(isValidTimezone('')).toBe(false);
    expect(isValidTimezone('Europe/Madrid; DROP')).toBe(false);
    expect(isValidTimezone(42)).toBe(false);
  });

  it('valida la ventana HH:MM-HH:MM', () => {
    expect(isValidUpdateWindow('03:00-05:00')).toBe(true);
    expect(isValidUpdateWindow('23:00-01:30')).toBe(true);
    expect(isValidUpdateWindow('03:00-03:00')).toBe(false);
    expect(isValidUpdateWindow('24:00-05:00')).toBe(false);
    expect(isValidUpdateWindow('3:00-5:00')).toBe(false);
    expect(isValidUpdateWindow('03:60-05:00')).toBe(false);
    expect(isValidUpdateWindow(null)).toBe(false);
  });
});
