import { FluidsSourceError } from '../lib/fluid-profile.types';
import { htmlFixture, htmlResponse } from '../testing/helpers';
import { IadaFluidsProvider } from './iada.provider';

const URL = 'https://iada.test/buscador.php';

function spyFetch(body = htmlFixture('iada-makes-cat1.html'), status = 200) {
  return jest
    .spyOn(global, 'fetch')
    .mockImplementation(async () => htmlResponse(body, status));
}

const sent = (spy: jest.SpyInstance, call = 0) => {
  const [url, init] = spy.mock.calls[call] as [string, RequestInit];
  return {
    url,
    init,
    headers: init.headers as Record<string, string>,
    form: new URLSearchParams(String(init.body)),
  };
};

describe('IadaFluidsProvider (petición saliente)', () => {
  const provider = new IadaFluidsProvider();

  beforeEach(() => {
    process.env.FLUIDS_IADA_URL = `${URL}/`;
    delete process.env.FLUIDS_IADA_REFERER;
  });
  afterEach(() => {
    delete process.env.FLUIDS_IADA_URL;
    delete process.env.FLUIDS_IADA_REFERER;
    jest.restoreAllMocks();
  });

  it('isConfigured sigue a FLUIDS_IADA_URL (vacía o con espacios = apagado)', () => {
    expect(provider.isConfigured()).toBe(true);
    process.env.FLUIDS_IADA_URL = '   ';
    expect(provider.isConfigured()).toBe(false);
    delete process.env.FLUIDS_IADA_URL;
    expect(provider.isConfigured()).toBe(false);
  });

  it('marcas: POST form-urlencoded con lang, action, endpoint y CategoryID', async () => {
    const spy = spyFetch();
    await provider.listMakes('CARS');
    const { url, init, headers, form } = sent(spy);
    expect(url).toBe(URL); // sin la barra final
    expect(init.method).toBe('POST');
    expect(headers['Content-Type']).toMatch(
      /^application\/x-www-form-urlencoded/,
    );
    expect(Object.fromEntries(form)).toEqual({
      lang: 'es',
      action: 'GetMakeList',
      endpoint: 'Makes',
      'params[CategoryID]': '1',
    });
  });

  it('modelos, tipos y recomendación: action, endpoint y parámetro de cada uno', async () => {
    const spy = spyFetch(htmlFixture('iada-models-audi-eu.html'));
    await provider.listModels('d9fe4c31099efeab');
    expect(Object.fromEntries(sent(spy, 0).form)).toEqual({
      lang: 'es',
      action: 'GetModelList',
      endpoint: 'Models',
      'params[MakeID]': 'd9fe4c31099efeab',
    });
    spy.mockImplementation(async () =>
      htmlResponse(htmlFixture('iada-types-audi-a5-f5.html')),
    );
    await provider.listTypes('03090538f0b00f47');
    expect(Object.fromEntries(sent(spy, 1).form)).toEqual({
      lang: 'es',
      action: 'GetTypeList',
      endpoint: 'Types',
      'params[ModelID]': '03090538f0b00f47',
    });
    spy.mockImplementation(async () =>
      htmlResponse(htmlFixture('iada-recommendation-audi-a5-50tdi.html')),
    );
    await provider.getRecommendation('709ab9376fa8ca99');
    expect(Object.fromEntries(sent(spy, 2).form)).toMatchObject({
      lang: 'es',
      action: 'TypeID2Recommendation',
      'params[Type]': '709ab9376fa8ca99',
    });
    // Todas las peticiones son al mismo destino.
    expect(spy.mock.calls.map((c) => c[0])).toEqual([URL, URL, URL]);
  });

  it('Referer solo si FLUIDS_IADA_REFERER está puesta', async () => {
    const spy = spyFetch();
    await provider.listMakes('CARS');
    expect(sent(spy, 0).headers).not.toHaveProperty('Referer');
    process.env.FLUIDS_IADA_REFERER = '   ';
    await provider.listMakes('CARS');
    expect(sent(spy, 1).headers).not.toHaveProperty('Referer');
    process.env.FLUIDS_IADA_REFERER = ' https://iada.test/buscador/ ';
    await provider.listMakes('CARS');
    expect(sent(spy, 2).headers.Referer).toBe('https://iada.test/buscador/');
  });

  it('no envía cookies ni datos del cliente: solo cabeceras técnicas y el id', async () => {
    const spy = spyFetch(htmlFixture('iada-recommendation-audi-a5-50tdi.html'));
    await provider.getRecommendation('709ab9376fa8ca99');
    const { headers, form, init } = sent(spy);
    expect(Object.keys(headers).sort()).toEqual([
      'Accept',
      'Content-Type',
      'User-Agent',
    ]);
    expect([...form.keys()].sort()).toEqual([
      'action',
      'endpoint',
      'lang',
      'params[Type]',
    ]);
    expect(String(init.body)).not.toMatch(/5502|tenant|user/i);
  });

  it('un id con forma rara no sale a la red', async () => {
    const spy = spyFetch();
    for (const bad of ['', 'a b', '../x', 'x&action=Evil', 'a'.repeat(33)]) {
      await expect(provider.listModels(bad)).rejects.toBeInstanceOf(
        FluidsSourceError,
      );
      await expect(provider.listTypes(bad)).rejects.toBeInstanceOf(
        FluidsSourceError,
      );
      await expect(provider.getRecommendation(bad)).rejects.toBeInstanceOf(
        FluidsSourceError,
      );
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('sin URL no hay petición y el error es NOT_CONFIGURED', async () => {
    delete process.env.FLUIDS_IADA_URL;
    const spy = spyFetch();
    await expect(provider.listMakes('CARS')).rejects.toMatchObject({
      kind: 'NOT_CONFIGURED',
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('500, 403, 429, red caída y timeout se traducen sin filtrar el cuerpo', async () => {
    const spy = spyFetch('<h1>secreto interno</h1>', 500);
    await expect(provider.listMakes('CARS')).rejects.toMatchObject({
      kind: 'UNAVAILABLE',
      status: 500,
    });
    spy.mockImplementation(async () => htmlResponse('x', 403));
    await expect(provider.listMakes('CARS')).rejects.toMatchObject({
      kind: 'AUTH',
    });
    spy.mockImplementation(async () => htmlResponse('x', 429));
    await expect(provider.listMakes('CARS')).rejects.toMatchObject({
      kind: 'RATE_LIMIT',
    });
    spy.mockRejectedValue(new Error('ECONNRESET'));
    await expect(provider.listMakes('CARS')).rejects.toMatchObject({
      kind: 'NETWORK',
    });
    spy.mockRejectedValue(
      Object.assign(new Error('aborted'), { name: 'AbortError' }),
    );
    await expect(provider.listMakes('CARS')).rejects.toMatchObject({
      kind: 'TIMEOUT',
    });
  });

  it('no sigue redirecciones (la petición lleva redirect: error y señal de timeout)', async () => {
    const spy = spyFetch();
    await provider.listMakes('CARS');
    expect(sent(spy).init).toMatchObject({ redirect: 'error' });
    expect(sent(spy).init.signal).toBeInstanceOf(AbortSignal);
  });

  it('HTML inesperado (200 con otra página) es BAD_RESPONSE', async () => {
    spyFetch('<html><body>Mantenimiento</body></html>');
    await expect(provider.listMakes('CARS')).rejects.toMatchObject({
      kind: 'BAD_RESPONSE',
    });
    await expect(provider.getRecommendation('ab12')).rejects.toMatchObject({
      kind: 'BAD_RESPONSE',
    });
  });
});
