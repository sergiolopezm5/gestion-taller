import { ASSISTANT_SYSTEM_PROMPT } from './assistant-prompt';

/** T-0062: el prompt enseña a separar trabajos distintos y a no inventar el nombre del cliente. */
describe('ASSISTANT_SYSTEM_PROMPT', () => {
  it('tiene la regla de separar trabajos distintos sin partir uno mismo', () => {
    expect(ASSISTANT_SYSTEM_PROMPT).toContain(
      'lleva un elemento por cada trabajo distinto',
    );
    expect(ASSISTANT_SYSTEM_PROMPT).toContain(
      'Las piezas o pasos de un MISMO trabajo van juntos',
    );
    expect(ASSISTANT_SYSTEM_PROMPT).toContain(
      '"cambio de aceite y filtro" → un trabajo',
    );
    expect(ASSISTANT_SYSTEM_PROMPT).toContain(
      '"pastillas y discos delanteros" → un trabajo',
    );
  });

  it('trae un ejemplo con dos trabajos y sin contacto', () => {
    expect(ASSISTANT_SYSTEM_PROMPT).toContain(
      '"jobs":[{"name":"cambio de aceite","minutes":null},{"name":"cambio de pastillas de freno","minutes":null}],"contact":null',
    );
  });

  it('el ejemplo completo es JSON válido con dos trabajos', () => {
    const line = ASSISTANT_SYSTEM_PROMPT.split('\n').find((l) =>
      l.includes('Ejemplo completo:'),
    );
    const json = line!.slice(line!.indexOf('→ ') + 2).replace(/\.$/, '');
    const parsed = JSON.parse(json) as {
      actions: { jobs: unknown[]; contact: unknown }[];
    };
    expect(parsed.actions[0].jobs).toHaveLength(2);
    expect(parsed.actions[0].contact).toBeNull();
  });

  it('sin marcador [NOMBRE_n], contact.name es null', () => {
    expect(ASSISTANT_SYSTEM_PROMPT).toContain(
      'Si en el texto no hay un marcador [NOMBRE_n], "contact.name" es null',
    );
  });
});
