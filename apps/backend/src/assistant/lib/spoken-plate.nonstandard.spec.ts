import { findNonStandardPlates } from './spoken-plate';

describe('findNonStandardPlates', () => {
  it.each([
    [
      'Nueva agenda para cambio de aceite, vehículo 7777 AA para mañana a las 9.',
      ['7777 AA'],
    ],
    ['pon la M 1234 AB mañana', []], // antigua española: la tokeniza PLATE
    ['coche AB 123 CD, cambio de aceite', ['AB 123 CD']],
    ['la matrícula es 7777-AA', ['7777-AA']],
    ['matrícula 12345 XY9 hoy', ['12345 XY9']],
    ['el vehículo con matrícula 7777AA', ['7777AA']],
    ['vehículo 7777 AA CAMBIO DE ACEITE', ['7777 AA']],
    ['la matrícula 1234 BCD', []], // estándar: ya la trata el tokenizador
    ['vehículo M 1234 AB', []], // estándar (provincia)
  ])('acepta/ignora %j', (text, expected) => {
    expect(findNonStandardPlates(text)).toEqual(expected);
  });

  it.each([
    ['a las 9 y a las 10:30'],
    ['mañana a las 9, vehículo del cliente'],
    ['quita 30 minutos al coche'],
    ['pon 2 litros de aceite'],
    ['el 15 de enero a las 10'],
    ['la OT-1234 está lista'],
    ['la OT 1234 AB'],
    ['llámale al 600123456 para el coche'],
    ['teléfono 600 12 34 56'],
    ['el 10 AM'],
    ['la 5 PM'],
    ['pon el 5W30'],
    ['el 206 HDI'],
    ['apunta 15 KG de sal'],
    ['la 7777 aa'], // minúsculas: sin disparador de matrícula no se arriesga
    ['vehículo 77'],
    ['el 2026'],
  ])('rechaza %j', (text) => {
    expect(findNonStandardPlates(text)).toEqual([]);
  });

  it('máximo tres', () => {
    expect(
      findNonStandardPlates(
        'matrícula AA 111 BB y matrícula CC 222 DD y matrícula EE 333 FF y matrícula GG 444 HH',
      ),
    ).toHaveLength(3);
  });
});
