import { parseClockCommand } from './clock-parser';

describe('parseClockCommand: fichajes', () => {
  it.each([
    ['Empieza fichaje en la 1234 BCD', '1234BCD'],
    ['empieza fichaje en la 1234bcd', '1234BCD'],
    ['Inicia el fichaje de la 1234 BCD.', '1234BCD'],
    ['comienza fichaje 1234-bcd', '1234BCD'],
    ['Ficha en la 1234 BCD', '1234BCD'],
    ['ficha en la mil doscientos treinta y cuatro be ce de', '1234BCD'],
    ['EMPIEZA FICHAJE EN LA UNO DOS TRES CUATRO BE CE DE', '1234BCD'],
    ['arranca el fichaje en la 5678 FGH', '5678FGH'],
    ['empiezo a fichar en la m 1234 ab', 'M1234AB'],
    [
      'Empieza fichaje en la 1234 be de barcelona ce de casa de de dinamarca',
      '1234BCD',
    ],
  ])('CLOCK_START con matrícula: %j', (text, plate) => {
    const { action } = parseClockCommand(text);
    expect(action).toMatchObject({
      type: 'CLOCK_START',
      plateHint: plate,
      digitsHint: null,
    });
  });

  it('CLOCK_START sin matrícula', () => {
    expect(parseClockCommand('empieza fichaje').action).toMatchObject({
      type: 'CLOCK_START',
      plateHint: null,
      digitsHint: null,
    });
  });

  it('CLOCK_START con solo dígitos', () => {
    expect(
      parseClockCommand('empieza fichaje en la del 1234').action,
    ).toMatchObject({
      type: 'CLOCK_START',
      plateHint: null,
      digitsHint: '1234',
    });
  });

  it('extrae el trabajo mencionado', () => {
    const { action } = parseClockCommand(
      'empieza fichaje en la 1234 BCD en el trabajo de cambio de embrague',
    );
    expect(action?.jobHint).toBe('cambio de embrague');
  });

  it.each([
    'Para fichaje',
    'para el fichaje.',
    'Para',
    'termino',
    'Terminé',
    'paro el fichaje',
    'termina fichaje',
    'acabo el fichaje de la 1234 BCD',
    'finalizo el trabajo',
  ])('CLOCK_STOP: %j', (text) => {
    expect(parseClockCommand(text).action?.type).toBe('CLOCK_STOP');
  });

  it.each([
    'hola que tal',
    'quiero apuntar hora y media de mano de obra a la 1234 BCD',
    'para qué sirve esto',
    'la ficha técnica de la 1234 BCD',
    'abre una OT a la 1234 BCD cambio de pastillas',
    'empieza y para el fichaje',
    '',
    '   ',
    'pon 4 litros de aceite 5W30 a la 1234 BCD',
  ])('no es un fichaje: %j', (text) => {
    expect(parseClockCommand(text).action).toBeNull();
  });

  it('avisa de acciones que no incluye el plan', () => {
    expect(
      parseClockCommand('apunta hora y media de mano de obra a la 1234 BCD')
        .mentionsAiActions,
    ).toBe(true);
    expect(
      parseClockCommand('abre una OT a la 1234 BCD').mentionsAiActions,
    ).toBe(true);
    // T-0023: una cita sin voiceAi da el aviso de plan, no «solo entiende fichajes».
    expect(
      parseClockCommand('cita para la 1234 BCD el jueves a las 10')
        .mentionsAiActions,
    ).toBe(true);
    expect(
      parseClockCommand('dame el primer hueco libre').mentionsAiActions,
    ).toBe(true);
    expect(parseClockCommand('hola').mentionsAiActions).toBe(false);
    expect(parseClockCommand('empieza fichaje').mentionsAiActions).toBe(false);
  });
});
