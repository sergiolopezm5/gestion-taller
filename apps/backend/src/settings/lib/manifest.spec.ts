import {
  buildManifest,
  deriveAppName,
  deriveShortName,
  themeColor,
} from './manifest';

describe('manifest', () => {
  it('deriveAppName: companyName sin espacios o nombre del taller, ≤45', () => {
    expect(deriveAppName('  Mi Taller ', 'X')).toBe('Mi Taller');
    expect(deriveAppName('   ', ' Taller ')).toBe('Taller');
    expect(deriveAppName(null, 'a'.repeat(60))).toHaveLength(45);
  });

  it('deriveShortName: ≤12 el nombre; si no, primera palabra recortada a 12', () => {
    expect(deriveShortName('Taller Pepe', null)).toBe('Taller Pepe');
    expect(deriveShortName('Talleres Hermanos García', null)).toBe('Talleres');
    expect(deriveShortName('Superlongpalabrota y más', null)).toBe(
      'Superlongpal',
    );
    expect(deriveShortName('Talleres Hermanos García', ' Pepe ')).toBe('Pepe');
  });

  it('themeColor: solo #RRGGBB; si no, #2575FF', () => {
    expect(themeColor('#12aB34')).toBe('#12aB34');
    for (const bad of ['red', '#123', '#12345G', 'javascript:1', '', null])
      expect(themeColor(bad)).toBe('#2575FF');
  });

  it('buildManifest no incluye ninguna clave fuera de §5.3', () => {
    const m = buildManifest({
      brandingId: 'b1',
      appKey: 'k'.repeat(24),
      appName: 'T',
      appShortName: null,
      logoVersion: 0,
      hasLogo: false,
      brandColor: null,
    });
    expect(Object.keys(m)).toHaveLength(11);
  });
});
