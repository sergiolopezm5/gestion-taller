import { fixture, htmlFixture } from '../testing/helpers';
import { FluidVariant, IadaOption } from './fluid-profile.types';
import { parseIadaOptions } from './iada-html';
import {
  buildPreselect,
  pickMake,
  pickModels,
  pickPreselectMake,
  pickType,
  yearsOverlap,
} from './iada-match';

const makes = parseIadaOptions(htmlFixture('iada-makes-cat1.html'), true);
const models = parseIadaOptions(htmlFixture('iada-models-audi-eu.html'));
const types = parseIadaOptions(htmlFixture('iada-types-audi-a5-f5.html'));

const castrol5502 = (): FluidVariant => {
  const raw = fixture<Array<Record<string, any>>>(
    'castrol-plate-5502NCV.json',
  )[0];
  return {
    sourceVehicleId: String(raw.id),
    make: raw.make,
    model: raw.model,
    type: raw.type,
    yearFrom: raw.yearFrom,
    yearTo: raw.yearTo,
    label: 'x',
  };
};

const opt = (id: string, name: string, yearFrom?: number, yearTo?: number) =>
  ({ id, name, label: name, yearFrom, yearTo }) as IadaOption;

describe('yearsOverlap', () => {
  it('es inclusivo y trata el extremo ausente como abierto', () => {
    const a = { yearFrom: 2018, yearTo: 2020 };
    expect(yearsOverlap(a, { yearFrom: 2020, yearTo: 2025 })).toBe(true);
    expect(
      yearsOverlap(
        { yearFrom: 2001, yearTo: 2008 },
        { yearFrom: 1995, yearTo: 2000 },
      ),
    ).toBe(false);
    expect(
      yearsOverlap({ yearFrom: 2018 }, { yearFrom: 2030, yearTo: 2031 }),
    ).toBe(true);
    expect(yearsOverlap({}, { yearFrom: 2000, yearTo: 2001 })).toBe(true);
  });
});

describe('cruce desde Castrol (5502NCV)', () => {
  it('marca igual sin tildes ni mayúsculas', () => {
    expect(pickMake('audi (eu)', makes)?.id).toBe('d9fe4c31099efeab');
    expect(pickMake('Audi', makes)).toBeUndefined();
  });

  it('modelo de Castrol como prefijo del de IADA con años solapados', () => {
    const v = castrol5502();
    expect(pickModels(v.model, v, models).map((m) => m.name)).toEqual([
      'A5, S5, RS 5, F5',
    ]);
  });

  it('MATCHED por el desempate de años idénticos (2018-2020 vs 2020-2025)', () => {
    const v = castrol5502();
    const make = pickMake(v.make, makes)!;
    const model = models.find((m) => m.id === '03090538f0b00f47')!;
    expect(
      pickType(v, [{ category: 'CARS', make, model, types }]),
    ).toMatchObject({
      status: 'MATCHED',
      candidate: {
        typeId: '709ab9376fa8ca99',
        category: 'CARS',
        make: 'Audi (EU)',
        model: 'A5, S5, RS 5, F5',
        type: 'A5 50 TDI quattro (210 kW)',
        yearFrom: 2020,
        yearTo: 2025,
        label: 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)',
      },
    });
  });

  it('AMBIGUOUS si los años no desempatan', () => {
    const v = { ...castrol5502(), yearFrom: 2019, yearTo: 2021 };
    const make = pickMake(v.make, makes)!;
    const model = models.find((m) => m.id === '03090538f0b00f47')!;
    const match = pickType(v, [{ category: 'LCV', make, model, types }]);
    expect(match.status).toBe('AMBIGUOUS');
    if (match.status === 'AMBIGUOUS') {
      expect(match.candidates.every((c) => c.category === 'LCV')).toBe(true);
      expect(match.candidates.map((c) => c.typeId)).toEqual([
        '2d5f6023f0e8ac17',
        '709ab9376fa8ca99',
      ]);
    }
  });

  it('NONE si el tipo no existe o los años no solapan', () => {
    const make = makes[0];
    const model = models[0];
    expect(
      pickType({ ...castrol5502(), type: 'Otro tipo' }, [
        { category: 'CARS', make, model, types },
      ]).status,
    ).toBe('NONE');
    expect(
      pickType({ ...castrol5502(), yearFrom: 2030, yearTo: 2031 }, [
        {
          category: 'CARS',
          make,
          model,
          types: [opt('a1', 'A5 50 TDI quattro (210 kW)', 2018, 2020)],
        },
      ]).status,
    ).toBe('NONE');
  });
});

describe('preselección desde TotalEnergies (1234BCD)', () => {
  it('AUDI -> «Audi (EU)» y la serie A4 -> «A4, S4, RS 4, 8D»', () => {
    const raw = fixture<{ results: Array<Record<string, string>> }>(
      'totalenergies-vrm-1234BCD.json',
    ).results[0];
    const make = pickPreselectMake(raw.manufacturer, makes)!;
    expect(make.label).toBe('Audi (EU)');
    const pre = buildPreselect(
      'CARS',
      make,
      raw.series,
      { yearFrom: 1995, yearTo: 2000 },
      models,
    );
    expect(pre.category).toBe('CARS');
    expect(pre.models.map((m) => m.label)).toEqual([
      'A4, S4, RS 4, 8D (1994-2001)',
    ]);
  });

  it('sin marca equivalente no hay preselección', () => {
    expect(pickPreselectMake('MARCA INEXISTENTE', makes)).toBeUndefined();
  });
});
