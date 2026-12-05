import { findFolded, foldText, foldWithMap, overlaps } from './text-fold';

describe('text-fold', () => {
  it('pliega mayúsculas, tildes, puntuación y espacios', () => {
    expect(foldText('  Cambio   de ACEITE, señor.  ')).toBe(
      'cambio de aceite senor',
    );
  });

  it('con keepPunctuation conserva los signos', () => {
    expect(foldText('A las 9:30.', { keepPunctuation: true })).toBe(
      'a las 9:30.',
    );
  });

  it('cada carácter plegado apunta a su carácter original aunque NFD cambie la longitud', () => {
    const text = 'Él pidió cambio';
    const folded = foldWithMap(text);
    expect(folded.text).toBe('el pidio cambio');
    const at = folded.text.indexOf('pidio');
    expect(text.slice(folded.starts[at], folded.ends[at + 4])).toBe('pidió');
  });

  it('un carácter ya descompuesto (e + tilde combinada) mide igual en el mapa', () => {
    const text = 'café solo';
    const folded = foldWithMap(text);
    expect(folded.text).toBe('cafe solo');
    expect(text.slice(folded.starts[0], folded.ends[3])).toBe('café');
  });

  describe('findFolded', () => {
    const text = 'Quiero un Cambio de Aceite y otro cambio de aceite.';

    it('encuentra sin distinguir mayúsculas, tildes ni espacios y devuelve la posición original', () => {
      const span = findFolded(
        'Quiero el CAMBIO  de  aceité',
        'cambio de aceite',
      );
      expect(span).toEqual([10, 28]);
    });

    it('la primera aparición no usada', () => {
      const first = findFolded(text, 'cambio de aceite')!;
      expect(text.slice(first[0], first[1])).toBe('Cambio de Aceite');
      const second = findFolded(text, 'cambio de aceite', [first])!;
      expect(second[0]).toBeGreaterThan(first[1]);
      expect(text.slice(second[0], second[1])).toBe('cambio de aceite');
      expect(findFolded(text, 'cambio de aceite', [first, second])).toBeNull();
    });

    it('solo en límite de palabra', () => {
      expect(
        findFolded('el descambio de aceite', 'cambio de aceite'),
      ).toBeNull();
      expect(findFolded('cambio de aceites', 'cambio de aceite')).toBeNull();
    });

    it('una pista vacía o de un carácter no se busca', () => {
      expect(findFolded(text, '')).toBeNull();
      expect(findFolded(text, null)).toBeNull();
      expect(findFolded(text, 'a')).toBeNull();
    });

    it('ignora la puntuación de la pista y del texto', () => {
      const span = findFolded('matrícula 7777-AA, gracias', '7777 AA')!;
      expect(span).toEqual([10, 17]);
    });
  });

  it('overlaps', () => {
    expect(overlaps([0, 5], [4, 8])).toBe(true);
    expect(overlaps([0, 5], [5, 8])).toBe(false);
  });
});
