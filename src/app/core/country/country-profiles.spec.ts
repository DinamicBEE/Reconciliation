import { COUNTRY_PROFILES } from './country-profiles';

describe('COUNTRY_PROFILES · invoice.queryUrl', () => {
  it('México arma la verificación del CFDI en el SAT con el UUID', () => {
    expect(COUNTRY_PROFILES.MX.invoice.queryUrl('6F8E2C1A-0000-4B1C-9A2B-123456789ABC')).toBe(
      'https://verificacfdi.facturaelectronica.sat.gob.mx/default.aspx?id=6F8E2C1A-0000-4B1C-9A2B-123456789ABC',
    );
  });

  it('Colombia arma la consulta del documento en la DIAN con el CUFE', () => {
    expect(COUNTRY_PROFILES.CO.invoice.queryUrl('abc123')).toBe(
      'https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=abc123',
    );
  });

  it.each(['MX', 'CO'] as const)('%s codifica el id para que no agregue parámetros ni rompa la URL', (code) => {
    const url = new URL(COUNTRY_PROFILES[code].invoice.queryUrl('a&b=c d#x'));

    expect(Array.from(url.searchParams.keys())).toHaveLength(1);
    expect(Array.from(url.searchParams.values())).toEqual(['a&b=c d#x']);
    expect(url.hash).toBe('');
  });
});
