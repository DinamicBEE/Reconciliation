import { CAPTURE_STATUS_META, folioDocTypeLabel } from './capture-run.util';

describe('CAPTURE_STATUS_META', () => {
  it('tiene texto y color para cada resultado de corrida', () => {
    expect(Object.keys(CAPTURE_STATUS_META).sort()).toEqual(['ERROR', 'INCOMPLETE', 'OK', 'RUNNING']);
    expect(CAPTURE_STATUS_META.OK.label).toBe('Completa');
  });
});

describe('folioDocTypeLabel', () => {
  it('distingue factura y nota crédito; otro tipo sale con su número', () => {
    expect(folioDocTypeLabel(1)).toBe('Factura');
    expect(folioDocTypeLabel(2)).toBe('Nota crédito');
    expect(folioDocTypeLabel(5)).toBe('Tipo 5');
  });
});
