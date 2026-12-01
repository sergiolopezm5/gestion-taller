import { replaceSpokenEmails } from './lib/spoken-email';
import { buildHarness, T } from './testing/harness';

/** Lo que recibe el LLM no puede llevar datos personales: matrículas (escritas o habladas), teléfonos ni correos. */
const SECRET = [
  /\b\d{4}[\s-]?[BCDFGHJKLMNPRSTVWXYZ]{3}\b/i,
  /\b[A-Z]{1,2}[\s-]?\d{4}[\s-]?[A-Z]{1,2}\b/,
  /\d{3}[\s-]?\d{2,3}[\s-]?\d{2,3}[\s-]?\d{2,3}/,
  /@/,
  /\d{3}[\s.\-()]{1,2}\d{2,3}[\s.\-()]{0,2}\d{2}/,
  /\b\d{8}\s?[A-Z]\b/i,
  /\b[XYZ][\s-]?\d{7}/i,
  /\barroba\b/i,
];

const CASES: [name: string, text: string][] = [
  [
    'matrícula actual con espacio',
    'hora de mano de obra a la 1234 BCD por el embrague',
  ],
  [
    'matrícula actual pegada y en minúsculas',
    'material a la 1234bcd, un filtro',
  ],
  ['matrícula actual con guion', 'material a la 1234-BCD, un filtro'],
  ['matrícula actual entre signos', 'material a la (1234 BCD), un filtro.'],
  [
    'matrícula provincial de una letra',
    'mano de obra a la B 1234 CD por frenos',
  ],
  [
    'matrícula provincial de dos letras con guiones',
    'mano de obra a la GR-1234-AB por frenos',
  ],
  ['dos matrículas', 'pasa el filtro de la 1234 BCD a la 5678 FGH'],
  [
    'matrícula hablada con palabras',
    'mano de obra a la uno dos tres cuatro be ce de por el embrague',
  ],
  [
    'matrícula hablada con número compuesto',
    'mano de obra a la mil doscientos treinta y cuatro be ce de por el embrague',
  ],
  [
    'matrícula con letras separadas',
    'mano de obra a la 1234 B C D por embrague',
  ],
  [
    'matrícula hablada en grupos',
    'mano de obra a la doce treinta y cuatro BCD',
  ],
  [
    'teléfono con espacios',
    'llama al 600 123 456 y pon mano de obra a la 1234 BCD',
  ],
  ['teléfono con prefijo', 'avisa al +34 600 12 34 56 de la 1234 BCD'],
  ['teléfono pegado', 'avisa al 600123456, hora de mano de obra'],
  ['correo', 'manda el presupuesto a pepe.garcia@taller.es de la 1234 BCD'],
  ['teléfono con puntos', 'llama al 600.123.456 por la factura'],
  ['teléfono con paréntesis', 'llama al (600) 12 34 56 por la factura'],
  [
    'teléfono con prefijo y guiones',
    'llama al +34 600-12-34-56 por la factura',
  ],
  ['DNI', 'el cliente con DNI 12345678Z trae el coche'],
  ['NIE', 'el cliente con NIE X1234567L trae el coche'],
  ['correo dictado', 'manda el presupuesto a juan arroba gmail punto com'],
  [
    'correo dictado con puntos en el nombre',
    'envía a ana punto ruiz arroba taller punto es hoy',
  ],
  [
    'todo junto',
    'abre una OT a la 1234 BCD, cliente 600 123 456, pepe@taller.es',
  ],
];

describe('Tokenización antes de llamar al LLM', () => {
  it.each(CASES)(
    '%s: el user prompt no lleva datos personales',
    async (_n, text) => {
      const h = buildHarness({ completion: '{"actions":[]}' });
      await h.service.create(T, { userId: 'u-a', role: 'ADMIN' }, { text });
      expect(h.completeJson).toHaveBeenCalledTimes(1);
      const { system, user } = h.completeJson.mock.calls[0][0] as {
        system: string;
        user: string;
      };
      for (const re of SECRET)
        expect({ re: String(re), found: user.match(re)?.[0] ?? null }).toEqual({
          re: String(re),
          found: null,
        });
      expect(system).not.toMatch(/1234|5678/);
      if (_n.includes('hablada')) {
        // no vale que la matrícula hablada pase en palabras: debe salir como marcador
        expect(user).toContain('[MATRICULA_1]');
        expect(user).not.toMatch(
          /\bbe ce de\b|\buno dos tres\b|\bmil doscientos\b/i,
        );
      }
    },
  );

  it('marcadores de DNI y correo dictado, y la reinyección los devuelve', async () => {
    const h = buildHarness({
      completion: JSON.stringify({
        actions: [
          {
            type: 'ADD_LABOR',
            jobHint: 'avisar a [CORREO_1] [DNI_1]',
            minutes: 10,
          },
        ],
      }),
    });
    const out = await h.interpreter.interpret(
      T,
      'avisa a juan arroba gmail punto com del 12345678Z',
    );
    const sent = (h.completeJson.mock.calls[0][0] as { user: string }).user;
    expect(sent).toContain('[CORREO_1]');
    expect(sent).toContain('[DNI_1]');
    expect(out.actions[0].input).toMatchObject({
      jobHint: 'avisar a juan@gmail.com 12345678Z',
    });
  });

  it('una "arroba" suelta que no forma un correo no se toca', () => {
    expect(replaceSpokenEmails('pesa una arroba de uvas')).toBe(
      'pesa una arroba de uvas',
    );
  });

  it('reinyección: el marcador de la respuesta se resuelve a la matrícula real en las pistas, no en el prompt', async () => {
    const text = 'revisar el embrague de la 1234 BCD y de la 5678 FGH';
    const h = buildHarness({
      completion: JSON.stringify({
        plate: '[MATRICULA_2]',
        actions: [
          {
            type: 'ADD_LABOR',
            jobHint: 'embrague de [MATRICULA_1]',
            minutes: 10,
          },
        ],
      }),
    });
    const out = await h.interpreter.interpret(T, text);
    const sent = (h.completeJson.mock.calls[0][0] as { user: string }).user;
    expect(sent).toContain('[MATRICULA_1]');
    expect(sent).toContain('[MATRICULA_2]');
    expect(out.actions[0].input).toMatchObject({
      plateHint: '5678FGH',
      jobHint: 'embrague de 1234 BCD',
    });
  });

  it('"Volver a hablar": las pistas del borrador previo tampoco llevan matrícula en claro', async () => {
    const h = buildHarness({ completion: '{"actions":[]}' });
    await h.interpreter.interpret(T, 'cambia a 20 minutos', {
      previous: [
        {
          type: 'ADD_LABOR',
          input: { plateHint: '1234BCD', jobHint: 'embrague', minutes: 30 },
        },
      ] as any,
    });
    const sent = (h.completeJson.mock.calls[0][0] as { user: string }).user;
    expect(sent).not.toMatch(/1234\s?BCD/i);
  });
});
