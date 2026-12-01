import { TestBed } from '@angular/core/testing';
import { BankFormatReader } from './bank-format-reader.service';

// `readSheet` simulado: cada test decide qué filas entrega (o si lanza).
const readSheet = vi.hoisted(() => vi.fn<(file: File) => Promise<unknown[][]>>());
vi.mock('read-excel-file/browser', () => ({ readSheet }));

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xlsx = (name = 'reporte.xlsx') => new File(['contenido'], name, { type: XLSX_TYPE });

const COLPATRIA_ROWS = [
  ['ID Movimiento', 'Naturaleza', 'Fecha', 'Descripción', 'Valor Débito', 'Valor Crédito'],
  [188, 'C', '2026-07-01', 'CREDIFACIL ABONO', 0, 156668],
];

describe('BankFormatReader', () => {
  let reader: BankFormatReader;

  beforeEach(() => {
    readSheet.mockReset();
    reader = TestBed.inject(BankFormatReader);
  });

  it('un banco sin regla pasa sin leer el archivo, aunque no sea .xlsx', async () => {
    const check = await reader.check('DIDI', new File(['x'], 'reporte.csv'));

    expect(check).toEqual({ ok: true, reason: null, missingColumns: [], headerRow: null, dataRows: 0 });
    expect(readSheet).not.toHaveBeenCalled();
  });

  it('un archivo que no termina en .xlsx se rechaza sin leerlo', async () => {
    const check = await reader.check('COLPATRIA', new File(['x'], 'extracto.xls'));

    expect(check).toEqual({
      ok: false,
      reason: 'El reporte debe ser un archivo .xlsx.',
      missingColumns: [],
      headerRow: null,
      dataRows: 0,
    });
    expect(readSheet).not.toHaveBeenCalled();
  });

  it('lee la primera hoja y revisa el encabezado con las reglas del banco', async () => {
    readSheet.mockResolvedValue(COLPATRIA_ROWS);
    const file = xlsx('Colpatria ADQ.XLSX');

    const check = await reader.check('COLPATRIA', file);

    expect(readSheet).toHaveBeenCalledExactlyOnceWith(file);
    expect(check).toEqual({ ok: true, reason: null, missingColumns: [], headerRow: 1, dataRows: 1 });
  });

  it('un reporte de otro banco devuelve el motivo y las columnas faltantes', async () => {
    readSheet.mockResolvedValue(COLPATRIA_ROWS);

    const check = await reader.check('CAJA_SOCIAL', xlsx());

    expect(check.ok).toBe(false);
    expect(check.reason).toContain('No parece un reporte de pagos QR de Caja Social');
    expect(check.missingColumns).toEqual(['FECHA_TRANSACCION', 'CODIGO_UNICO_REAL', 'VALOR_VENTA', 'NUMERO_APROBACION']);
  });

  it('si la lectura falla no rechaza: devuelve ok false con el motivo', async () => {
    readSheet.mockRejectedValue(new Error('zip inválido'));

    await expect(reader.check('BANCOLOMBIA', xlsx())).resolves.toEqual({
      ok: false,
      reason: 'No se pudo leer el archivo: no es un .xlsx válido.',
      missingColumns: [],
      headerRow: null,
      dataRows: 0,
    });
  });
});
