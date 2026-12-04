import {
  normalizeTempText,
  temporaryVehicleLabel,
} from './temporary-vehicle.util';

describe('temporary-vehicle.util', () => {
  it('normaliza recortando y vacío a null sin cambiar mayúsculas', () => {
    expect(normalizeTempText('  Seat ')).toBe('Seat');
    expect(normalizeTempText('   ')).toBeNull();
    expect(normalizeTempText(undefined)).toBeNull();
  });
  it('compone la etiqueta', () => {
    expect(temporaryVehicleLabel('Seat', 'Ibiza')).toBe('Seat Ibiza');
    expect(temporaryVehicleLabel('Seat', null)).toBe('Seat');
    expect(temporaryVehicleLabel(null, ' Ibiza ')).toBe('Ibiza');
    expect(temporaryVehicleLabel('', null)).toBeNull();
  });
});
