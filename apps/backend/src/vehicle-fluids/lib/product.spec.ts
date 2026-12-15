import {
  iadaProductSlug,
  MAX_IMAGE_URL_LENGTH,
  safeImageUrl,
  safeProductId,
} from './product';

const SITE_BEFORE = process.env.FLUIDS_IADA_SITE_URL;
beforeAll(() => {
  process.env.FLUIDS_IADA_SITE_URL = 'https://www.iada.es';
});
afterAll(() => {
  if (SITE_BEFORE === undefined) delete process.env.FLUIDS_IADA_SITE_URL;
  else process.env.FLUIDS_IADA_SITE_URL = SITE_BEFORE;
});

describe('safeProductId', () => {
  it('acepta ids de Castrol, TotalEnergies e IADA', () => {
    expect(safeProductId(468567)).toBe('468567');
    expect(safeProductId('5282dfa97a068e4f54cc6020f8db8686')).toBe(
      '5282dfa97a068e4f54cc6020f8db8686',
    );
    expect(safeProductId('altior-5w30-fully-snthetic')).toBe(
      'altior-5w30-fully-snthetic',
    );
  });
  it('rechaza lo que no tiene la forma', () => {
    for (const bad of ['', 'a b', '../x', 'a/b', 'x'.repeat(101), -1, 1.5, {}])
      expect(safeProductId(bad)).toBeUndefined();
  });
});

describe('safeImageUrl', () => {
  it('acepta https con ruta y query', () => {
    expect(
      safeImageUrl(
        'https://castrol.com/content/dam/castrol/edge_5w30_ll.jpg?variant=1',
      ),
    ).toBe(
      'https://castrol.com/content/dam/castrol/edge_5w30_ll.jpg?variant=1',
    );
  });
  it('rechaza otros esquemas, credenciales, espacios, comillas y URLs largas', () => {
    const bad = [
      'http://castrol.com/a.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      '//castrol.com/a.jpg',
      'https://user:pass@castrol.com/a.jpg',
      'https://castrol.com/a b.jpg',
      'https://castrol.com/a".jpg',
      'https://castrol.com/<x>.jpg',
      'https://castrol.com/a\\b.jpg',
      'https://castrol.com/a.jpg),url(https://evil.test/t.gif',
      'https://castrol.com/a;b.jpg',
      'https://castrol.com/a\u0000.jpg',
      `https://castrol.com/${'a'.repeat(MAX_IMAGE_URL_LENGTH)}.jpg`,
      'https://',
      42,
      undefined,
    ];
    for (const value of bad) expect(safeImageUrl(value)).toBeUndefined();
  });
});

describe('iadaProductSlug', () => {
  it('sin FLUIDS_IADA_SITE_URL no se reconoce ningún slug; el origen sale de la variable', () => {
    const url = 'https://www.iada.es/product/techplus/';
    delete process.env.FLUIDS_IADA_SITE_URL;
    expect(iadaProductSlug(url)).toBeUndefined();
    process.env.FLUIDS_IADA_SITE_URL = 'https://www.iada.test/';
    expect(iadaProductSlug(url)).toBeUndefined();
    expect(iadaProductSlug('https://www.iada.test/product/techplus/')).toBe(
      'techplus',
    );
    process.env.FLUIDS_IADA_SITE_URL = 'http://www.iada.test';
    expect(
      iadaProductSlug('http://www.iada.test/product/techplus/'),
    ).toBeUndefined();
    process.env.FLUIDS_IADA_SITE_URL = 'https://www.iada.es';
  });

  it.each([
    'https://www.iada.es/tienda',
    'https://www.iada.es:8443',
    'https://user:pass@www.iada.es',
    'https://www.iada.es?x=1',
    'https://203.0.113.5',
  ])(
    'FLUIDS_IADA_SITE_URL que no es un origen exacto (%s): ningún slug',
    (site) => {
      process.env.FLUIDS_IADA_SITE_URL = site;
      expect(iadaProductSlug(`${site}/product/techplus/`)).toBeUndefined();
      process.env.FLUIDS_IADA_SITE_URL = 'https://www.iada.es';
    },
  );

  it('solo la página de producto de IADA', () => {
    expect(
      iadaProductSlug(
        'https://www.iada.es/product/techplus-0w30-fully-synthetic/',
      ),
    ).toBe('techplus-0w30-fully-synthetic');
  });
  it('cualquier otra URL se ignora', () => {
    const bad = [
      'http://www.iada.es/product/techplus/',
      'https://iada.es/product/techplus/',
      'https://www.iada.es.evil.com/product/techplus/',
      'https://www.iada.es/product/techplus',
      'https://www.iada.es/product/Techplus/',
      'https://www.iada.es/product/tech_plus/',
      'https://www.iada.es/product/a/b/',
      'https://www.iada.es/product/techplus/?x=1',
      `https://www.iada.es/product/${'a'.repeat(101)}/`,
      'https://www.iada.es/categoria/techplus/',
      'javascript:alert(4)',
      'x',
      undefined,
    ];
    for (const href of bad) expect(iadaProductSlug(href)).toBeUndefined();
  });
});
