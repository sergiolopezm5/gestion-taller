import { AiProviderError } from '../ai/ai.types';
import {
  AssistantInterpreterService,
  composeActions,
} from './assistant-interpreter.service';
import { ParsedAssistantAction } from './lib/assistant-actions.parser';

const TENANT = 'tenant-1';
const CONFIG = { provider: 'OPENAI_COMPATIBLE', apiKey: 'k', model: 'm' };

function build(
  opts: {
    allowed?: boolean;
    config?: unknown;
    completion?: string | Error;
  } = {},
) {
  const completeJson = jest.fn(async () => {
    if (opts.completion instanceof Error) throw opts.completion;
    return opts.completion ?? '{"actions":[]}';
  });
  const settings = {
    isVoiceAiAllowed: jest.fn().mockResolvedValue(opts.allowed ?? true),
  };
  const aiSettings = {
    resolve: jest
      .fn()
      .mockResolvedValue(opts.config === undefined ? CONFIG : opts.config),
    llmFor: jest.fn().mockReturnValue({ name: 'fake', completeJson }),
  };
  const service = new AssistantInterpreterService(
    settings as any,
    aiSettings as any,
  );
  return { service, settings, aiSettings, completeJson };
}

const llm = (value: unknown) => JSON.stringify(value);

describe('AssistantInterpreterService', () => {
  it('un fichaje se entiende sin IA y no llama al LLM', async () => {
    const { service, completeJson, settings } = build();
    const out = await service.interpret(
      TENANT,
      'empieza fichaje en la 1234 BCD',
    );
    expect(out.usedAi).toBe(false);
    expect(out.actions).toEqual([
      {
        type: 'CLOCK_START',
        input: { plateHint: '1234BCD', digitsHint: null, jobHint: null },
        spans: expect.any(Object),
      },
    ]);
    expect(completeJson).not.toHaveBeenCalled();
    expect(settings.isVoiceAiAllowed).not.toHaveBeenCalled();
  });

  describe('sin la feature o sin IA', () => {
    it('sin la feature: aviso de "solo fichajes"', async () => {
      const { service, completeJson } = build({ allowed: false });
      const out = await service.interpret(TENANT, 'buenos días');
      expect(out).toMatchObject({
        actions: [],
        usedAi: false,
        notUnderstood: ['buenos días'],
      });
      expect(out.notice).toMatch(/solo entiende fichajes/);
      expect(completeJson).not.toHaveBeenCalled();
    });

    it('sin la feature y mencionando MO o material: "no incluido en el plan"', async () => {
      const { service } = build({ allowed: false });
      const out = await service.interpret(
        TENANT,
        'una hora de mano de obra a la 1234 BCD',
      );
      expect(out.notice).toMatch(/no está incluido en el plan del taller/);
    });

    it('con la feature y sin LLM configurado: "Falta configurar la IA del taller"', async () => {
      const { service, completeJson } = build({ config: null });
      const out = await service.interpret(TENANT, 'cuatro litros de aceite');
      expect(out.notice).toBe('Falta configurar la IA del taller.');
      expect(out.actions).toEqual([]);
      expect(completeJson).not.toHaveBeenCalled();
    });
  });

  describe('con IA', () => {
    const TEXT =
      'una hora y media de mano de obra a la 1234 BCD, llama al 600 123 456 o a pepe@taller.es, y la 5678-FGH';

    it.each([
      'una hora y media de mano de obra a la uno dos tres cuatro be ce de por el embrague',
      'una hora y media a la mil doscientos treinta y cuatro be de Barcelona ce de casa de de dinamarca por el embrague',
      'una hora y media a la Uno, dos, tres, cuatro... BE, CE, DE. por el embrague',
      'una hora y media a la uno dos tres cuatro bcd por el embrague',
    ])(
      'matrícula dictada con palabras: normaliza y tokeniza antes de enviar (%#)',
      async (text) => {
        const { service, completeJson } = build({
          completion: llm({
            plate: '[MATRICULA_1]',
            actions: [
              {
                type: 'ADD_LABOR',
                jobHint: 'embrague',
                minutes: 90,
                note: null,
              },
            ],
          }),
        });
        const out = await service.interpret(TENANT, text);
        const [request] = completeJson.mock.calls[0] as unknown as [
          { system: string; user: string },
        ];
        expect(request.user).toContain('[MATRICULA_1]');
        // ni los dígitos ni las letras de la matrícula, dichos con palabras o ya escritos
        const rest = request.user.replace(/\[MATRICULA_\d+\]/g, '');
        expect(rest).not.toMatch(/\d/);
        expect(rest).not.toMatch(
          /\b(uno|dos|tres|cuatro|mil|doscientos|treinta|be|ce|de barcelona|casa|dinamarca|bcd)\b/i,
        );
        expect(request.user).not.toMatch(/1234|BCD/i);
        expect(request.user).toContain('por el embrague');
        // y la matrícula vuelve a reinyectarse en local al resolver
        expect(out.actions[0].input).toMatchObject({ plateHint: '1234BCD' });
      },
    );

    it('el LLM solo recibe texto tokenizado: ni matrículas, ni teléfonos, ni correos, ni datos de la BD', async () => {
      const { service, completeJson } = build({
        completion: llm({ plate: '[MATRICULA_1]', actions: [] }),
      });
      await service.interpret(TENANT, TEXT);
      const [request, config] = completeJson.mock.calls[0] as unknown as [
        { system: string; user: string; temperature: number },
        { timeoutMs: number },
      ];
      const sent = `${request.system}\n${request.user}`;
      expect(sent).not.toMatch(/1234\s?BCD|5678-?\s?FGH/i);
      expect(sent).not.toMatch(/600\s?123\s?456/);
      expect(sent).not.toMatch(/pepe@taller\.es/);
      expect(request.user).toContain('[MATRICULA_1]');
      expect(request.user).toContain('[TELEFONO_1]');
      expect(request.user).toContain('[CORREO_1]');
      expect(request.temperature).toBe(0);
      expect(config.timeoutMs).toBe(20_000);
    });

    it('construye las acciones con la matrícula reinyectada y normalizada, sin ids', async () => {
      const { service } = build({
        completion: llm({
          plate: '[MATRICULA_1]',
          actions: [
            { type: 'ADD_LABOR', jobHint: 'embrague', minutes: 90, note: null },
            {
              type: 'ADD_MATERIAL',
              query: 'aceite 5W30',
              quantity: 4,
              unit: 'L',
              jobHint: null,
              inventoryItemId: 'inventado',
            },
          ],
        }),
      });
      const out = await service.interpret(
        TENANT,
        'hora y media de mano de obra a la 1234 BCD por el embrague y 4 litros de aceite 5W30',
      );
      expect(out.usedAi).toBe(true);
      expect(out.notice).toBeNull();
      expect(out.actions).toEqual([
        {
          type: 'ADD_LABOR',
          input: {
            plateHint: '1234BCD',
            digitsHint: null,
            jobHint: 'embrague',
            minutes: 90,
            note: null,
          },
          spans: expect.any(Object),
        },
        {
          type: 'ADD_MATERIAL',
          input: {
            plateHint: '1234BCD',
            digitsHint: null,
            query: 'aceite 5W30',
            quantity: 4,
            unit: 'L',
            jobHint: null,
          },
          spans: expect.any(Object),
        },
      ]);
    });

    it('el quote localiza el dato en la frase original y no llega a input ni a spans como texto', async () => {
      const text =
        'cita el lunes a las 9 de la mañana, cambio de aceite media hora';
      const { service } = build({
        completion: llm({
          plate: null,
          actions: [
            {
              type: 'CREATE_APPOINTMENT',
              jobs: [
                {
                  name: 'Cambio de lubricante',
                  minutes: 30,
                  quote: 'cambio de aceite',
                },
              ],
              when: {
                mode: 'EXACT',
                day: { kind: 'WEEKDAY', weekday: 1 },
                time: '09:00',
                partOfDay: 'AM',
              },
              mechanicHint: null,
              quotes: { note: 'texto que no está' },
            },
          ],
        }),
      });
      const [action] = (await service.interpret(TENANT, text)).actions;
      const slice = (slot: string) =>
        text.slice(...(action.spans![slot] as [number, number]));
      expect(slice('day')).toBe('lunes');
      expect(slice('time')).toBe('a las 9 de la mañana');
      expect(slice('jobs.0')).toBe('cambio de aceite');
      expect(slice('jobs.0.minutes')).toBe('media hora');
      // El nombre del trabajo sigue siendo el del LLM, y el quote no se guarda en `input`.
      expect(action.input.jobs).toEqual([
        { name: 'Cambio de lubricante', minutes: 30 },
      ]);
      expect(JSON.stringify(action.input)).not.toContain('quote');
    });

    it('la matrícula dicha con palabras se resuelve en local aunque el LLM no devuelva marcador', async () => {
      const { service } = build({
        completion: llm({
          plate: null,
          actions: [{ type: 'ADD_LABOR', jobHint: 'frenos', minutes: 30 }],
        }),
      });
      const out = await service.interpret(
        TENANT,
        'media hora de frenos a la uno dos tres cuatro be ce de',
      );
      expect(out.actions[0].input).toMatchObject({ plateHint: '1234BCD' });
    });

    it('si el LLM devuelve un fichaje, se construye igual que el del analizador', async () => {
      const { service } = build({
        completion: llm({
          plate: '[MATRICULA_1]',
          actions: [{ type: 'CLOCK_START', jobHint: 'embrague' }],
        }),
      });
      // el analizador de fichajes no lo entiende (sin verbo de inicio claro)
      const out = await service.interpret(
        TENANT,
        'ponte con el embrague de la 1234 BCD',
      );
      expect(out.usedAi).toBe(true);
      expect(out.actions).toEqual([
        {
          type: 'CLOCK_START',
          input: {
            plateHint: '1234BCD',
            digitsHint: null,
            jobHint: 'embrague',
          },
          spans: expect.any(Object),
        },
      ]);
    });

    it('los avisos no se mezclan: sin acciones válidas, aviso y notUnderstood', async () => {
      const { service } = build({
        completion: llm({
          actions: [{ type: 'BORRAR_TODO' }],
          notUnderstood: ['hola'],
        }),
      });
      const out = await service.interpret(TENANT, 'borra todo');
      expect(out.actions).toEqual([]);
      expect(out.notUnderstood).toEqual(['BORRAR_TODO', 'hola']);
      expect(out.notice).toMatch(/No se ha entendido/);
    });

    it('"Volver a hablar": las pistas del borrador van en el prompt sin ids', async () => {
      const { service, completeJson } = build();
      await service.interpret(TENANT, 'mejor 5W40', {
        previous: [
          {
            type: 'ADD_MATERIAL',
            query: 'aceite 5W30',
            quantity: 4,
            unit: 'L',
          },
        ],
      });
      const request = (completeJson.mock.calls[0] as unknown[])[0] as {
        user: string;
      };
      expect(request.user).toContain('ADD_MATERIAL | material: aceite 5W30');
      expect(request.user).toContain('mejor 5W40');
    });
  });

  describe('fallo del LLM', () => {
    it.each([
      ['TIMEOUT', /La IA que interpreta la frase tardó demasiado/],
      ['AUTH', /clave de la IA que interpreta la frase/],
      ['QUOTA', /cuota de la IA que interpreta la frase/],
      ['NETWORK', /No se pudo contactar con la IA que interpreta la frase/],
    ] as const)(
      '%s → borrador sin acciones, con la transcripción y un aviso en español',
      async (kind, expected) => {
        const { service } = build({
          completion: new AiProviderError(
            'mensaje interno del proveedor',
            kind,
          ),
        });
        const out = await service.interpret(TENANT, 'una hora de mano de obra');
        expect(out.actions).toEqual([]);
        expect(out.usedAi).toBe(true);
        expect(out.notice).toMatch(expected);
        expect(out.notice).not.toMatch(/proveedor/);
        expect(out.notUnderstood).toEqual(['una hora de mano de obra']);
      },
    );

    it('UNAVAILABLE (IA saturada) → aviso que nombra a la IA que interpreta la frase', async () => {
      const { service } = build({
        completion: new AiProviderError('503 interno', 'UNAVAILABLE'),
      });
      const out = await service.interpret(TENANT, 'una hora de mano de obra');
      expect(out.actions).toEqual([]);
      expect(out.notice).toBe(
        'La IA que interpreta la frase no está disponible ahora mismo (servicio saturado). Inténtalo en un momento o cambia de proveedor en Ajustes. Puedes editar el texto y volver a intentarlo.',
      );
      expect(out.notice).not.toMatch(/503/);
    });

    it('una respuesta que no es JSON nunca se devuelve cruda', async () => {
      const { service } = build({
        completion: 'SECRETO-DEL-PROVEEDOR no es json',
      });
      const out = await service.interpret(TENANT, 'una hora de mano de obra');
      expect(out.actions).toEqual([]);
      expect(out.notice).toMatch(/no devolvió una respuesta/);
      expect(JSON.stringify(out)).not.toMatch(/SECRETO/);
    });

    it('un error inesperado también da aviso genérico, no excepción', async () => {
      const { service } = build({ completion: new Error('boom con texto') });
      const out = await service.interpret(TENANT, 'una hora de mano de obra');
      expect(out.notice).toMatch(/No se pudo usar la IA/);
      expect(JSON.stringify(out)).not.toMatch(/boom/);
    });
  });
});

describe('composeActions (D-098)', () => {
  const clock: ParsedAssistantAction = { type: 'CLOCK_STOP' };
  const labor: ParsedAssistantAction = {
    type: 'ADD_LABOR',
    jobHint: 'a',
    minutes: 1,
    note: null,
  };
  const material: ParsedAssistantAction = {
    type: 'ADD_MATERIAL',
    query: 'b',
    quantity: 1,
    unit: null,
    jobHint: null,
  };
  const create: ParsedAssistantAction = {
    type: 'CREATE_WORK_ORDER',
    jobs: [{ name: 'c', minutes: null }],
    note: null,
  };

  it('un fichaje va solo', () => {
    expect(composeActions([clock, labor, material])).toEqual({
      kept: [clock],
      dropped: [labor, material],
    });
  });
  it('crear OT va sola', () => {
    expect(composeActions([create, material, create])).toEqual({
      kept: [create],
      dropped: [material, create],
    });
  });
  it('MO y material pueden ir juntos; lo demás sobra', () => {
    expect(composeActions([labor, material, clock, create])).toEqual({
      kept: [labor, material],
      dropped: [clock, create],
    });
  });
  it('sin acciones no hay nada que componer', () => {
    expect(composeActions([])).toEqual({ kept: [], dropped: [] });
  });
});
