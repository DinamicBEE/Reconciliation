import { defaultLogRange, rangeDays, rangeError } from './log-filters.util';

describe('defaultLogRange', () => {
  it('son los últimos 7 días a medianoche local, hoy incluido', () => {
    const [from, to] = defaultLogRange(new Date(2026, 9, 20, 15, 30));

    expect(from).toEqual(new Date(2026, 9, 14));
    expect(to).toEqual(new Date(2026, 9, 20));
    expect(rangeDays([from, to])).toBe(7);
  });

  it('cruza el cambio de mes', () => {
    expect(defaultLogRange(new Date(2026, 10, 3))[0]).toEqual(new Date(2026, 9, 28));
  });
});

describe('rangeDays', () => {
  it('cuenta ambos extremos', () => {
    expect(rangeDays([new Date(2026, 9, 1), new Date(2026, 9, 1)])).toBe(1);
    expect(rangeDays([new Date(2026, 9, 1), new Date(2026, 9, 31)])).toBe(31);
  });

  it('es 0 sin rango, incompleto o con un extremo vacío', () => {
    expect(rangeDays(null)).toBe(0);
    expect(rangeDays([])).toBe(0);
    expect(rangeDays([new Date(2026, 9, 1)])).toBe(0);
    expect(rangeDays([new Date(2026, 9, 1), null as unknown as Date])).toBe(0);
  });
});

describe('rangeError', () => {
  it('un rango de hasta 31 días es válido', () => {
    expect(rangeError([new Date(2026, 9, 1), new Date(2026, 9, 31)])).toBeNull();
  });

  it('sin rango pide elegirlo', () => {
    expect(rangeError(null)).toBe('Elige el rango de días.');
    expect(rangeError([])).toBe('Elige el rango de días.');
  });

  it('más de 31 días se rechaza', () => {
    expect(rangeError([new Date(2026, 9, 1), new Date(2026, 10, 1)])).toBe(
      'El rango acepta como máximo 31 días; elige uno más corto.',
    );
  });
});
