import { SheetRow, checkBankFormat, hasBankFormat } from './bank-format.util';

// Encabezados copiados de los reportes reales de `public/` (primera hoja, tal como la entrega read-excel-file).
const BANCOLOMBIA_HEADER = [
  'NIT',
  'CODIGO ESTABLECIMIENTO',
  'ORIGEN DE LA COMPRA',
  'TIPO TRANSACCION',
  'FRANQUICIA',
  'FECHA DE TRANSACCION',
  'FECHA DE CANJE',
  'VALOR COMPRA',
  'VALOR TOTAL',
  'VALOR NETO',
  'CODIGO AUTORIZACION',
  'TIPO TARJETA',
  'NO TERMINAL',
];
const BANCOLOMBIA_ROW = ['900665499', '13970884', 'Electronico', 'COMPRA', 'MASTERCARD', '20260705', '20260706', 64784, 70197, 67076.14, '520787', 'DEBITO NACIONAL', '000B0RB7'];

const COLPATRIA_HEADER = ['ID Movimiento', 'Naturaleza', 'Nit', 'No Nota', 'Referencia', 'Tipo Cuenta', 'No Cuenta', 'Fecha', 'Oficina', 'Descripción', 'Valor Débito', 'Valor Crédito'];
const COLPATRIA_ROW = [188, 'C', 9006654991, 0, null, 'Cuenta Corriente', 4921013715, new Date(Date.UTC(2026, 6, 1)), 'CENTRAL DE CANJ', 'CREDIFACIL ABONO', 0, 156668];

// Texto con ";" pegado en una celda: Excel lo parte en cada coma (aquí, la del valor "5,60457E+14").
const DAVIVIENDA_ROWS: SheetRow[] = [
  ['Davivienda;;;;;;;;;;;;;;;;;;;;;', null],
  [
    'TRN;COMERCIO;FRANQUICIA;CUENTA;F VALE;F PROCESO;F ABONO;TARJETA;HORA TRN;COMPROBANTE;AUTORIZACION;TERMINAL;VLR COMPRA;VLR IVA;VLR PROPINA;VLR TOTAL;VLR COMISION;VLR RETE IVA;VLR RETE ICA;VLR RETE FUENTE;VLR ABONO;T TARJETA',
    null,
  ],
  ['6;13970884;DCN;5', '60457E+14;20260703;20260704;20260704;7196;10205000;317;102051;000B0RBF;113713;0;0;113713;2104;0;471;1706;109432;0'],
  ['6;13970900;DCN;5', '60457E+14;20260703;20260704;20260704;7993;17453300;3073;174533;000B1M8Z;31202;3026;0;34228;577;454;129;468;32600;0'],
];

const CAJA_SOCIAL_ROWS: SheetRow[] = [
  [
    'FECHA_TRANSACCION;HORA_TRANSACCION;FECHA_ABONO_A_CUENTA;ENTIDAD_ORIGEN;CODIGO_UNICO_REAL;NOMBRE_RECEPTOR;TERMINAL;ESTADO_TX;VALOR_VENTA;COMISION;IVA;VALOR_NETO;NUMERO_APROBACION;ID_MOL',
    null,
  ],
  ['3/07/2026;13:29:28;3/07/2026;NEQUI;0035498971;HICO FISH SAS;P2M00001;APROBADA;131.600', '00;0;0;0;947651;20260703ENT1'],
];

// Consolidado de Rappi: dos filas de grupos y el encabezado en la fila 3.
const RAPPI_ROWS: SheetRow[] = [
  ['CONSOLIDADO POR ORDEN', 'CONSOLIDADO POR ORDEN', 'COBROS', 'COBROS'],
  ['DATOS DEL PEDIDO', 'VENTAS NETAS', 'USO Y ALQUILER DE PLATAFORMA RAPPI', 'SUBTOTAL (ANTES DE IMPUESTOS)'],
  [
    'STORE ID',
    'ORDEN ID',
    'TIENDA',
    'ESTADO',
    'FECHA DE CIERRE',
    'MÉTTODO PAGO',
    'VENTAS SIN DESCUENTO',
    'VENTAS CON DESCUENTO',
    null,
    'USO Y ALQUILER DE PLATAFORMA RAPPI',
    'PORCENTAJE',
    'SUBTOTAL ANTES DE IMPUESTOS',
  ],
  [900057666, 2475117229, 'Hipermar Fish, Calle 69', 'pending_review', 'mié 01 jul. 2026, 09:05:00', 'cc', 30037.5, 30037.5, 30037.5, -1802.25, '6.0 %', 28235.25],
  [900057666, 2475618234, 'Hipermar Fish, Calle 69', 'pending_review', 'mié 01 jul. 2026, 09:13:57', 'cc', 53800, 53800, 53800, -3228, '6.0 %', 50572],
];

const RAPPI_PAGO_HEADER = [
  'Fecha de creación orden',
  'ID de la órden',
  'ID del paidlot',
  'ID de la tienda',
  'Nombre de la tienda',
  'Estado de la órden',
  'Tipo de transacción',
  'Venta Bruta',
  'Uso y alquiler de plataforma Rappi',
  'Subtotal antes de impuestos',
  'Valor neto',
];
const RAPPI_PAGO_ROWS: SheetRow[] = [
  ['Info General', null, null, null, null, null, null, 'Venta y descuentos para llegar a la venta neta', null, 'Subtotal antes de impuestos', 'Totales'],
  RAPPI_PAGO_HEADER,
  ['mié. 01 jul. 2026, 12:06:26 p. m.', 2475835594, 24639428, 900468804, 'Coctel Del Mar S Usaquen', 'pending_review', 'ORDEN', 62400, -11856, 44138.6, 47571.25],
];

// Reporte que no es de ningún banco (como `con21_sin_coincidencia.xlsx`).
const OTHER_REPORT: SheetRow[] = [
  ['Sin coincidencia — CON-0021', null, null, null],
  [null, null, null, null],
  ['Grupo', 'Compras', 'Valor total (COP)', 'Cómo se clasificó'],
  ['Terminal BEA, 2 al 5 de julio', 246, 69210924, 'Código de terminal que empieza por BEA.'],
];

const blank = (): SheetRow => [null, '', '  '];

describe('hasBankFormat', () => {
  it('reconoce los bancos y canales con regla', () => {
    for (const bank of ['BANCOLOMBIA', 'COLPATRIA', 'DAVIVIENDA', 'CAJA_SOCIAL', 'RAPPI', 'RAPPI_PAGO']) {
      expect(hasBankFormat(bank)).toBe(true);
    }
  });

  it('un banco desconocido, vacío o nulo no tiene regla', () => {
    expect(hasBankFormat('DIDI')).toBe(false);
    expect(hasBankFormat('bancolombia')).toBe(false);
    expect(hasBankFormat('')).toBe(false);
    expect(hasBankFormat(null)).toBe(false);
    expect(hasBankFormat(undefined)).toBe(false);
  });
});

describe('checkBankFormat', () => {
  describe('reportes que sirven', () => {
    it('Bancolombia con el encabezado en la primera fila', () => {
      expect(checkBankFormat('BANCOLOMBIA', [BANCOLOMBIA_HEADER, BANCOLOMBIA_ROW, BANCOLOMBIA_ROW])).toEqual({
        ok: true,
        reason: null,
        missingColumns: [],
        headerRow: 1,
        dataRows: 2,
      });
    });

    it('Bancolombia encuentra el encabezado debajo de filas de título y no cuenta las filas en blanco', () => {
      const rows: SheetRow[] = [['Reporte Conciliar'], blank(), BANCOLOMBIA_HEADER, BANCOLOMBIA_ROW, blank(), BANCOLOMBIA_ROW];

      expect(checkBankFormat('BANCOLOMBIA', rows)).toMatchObject({ ok: true, headerRow: 3, dataRows: 2 });
    });

    it('Bancolombia ignora mayúsculas/minúsculas y espacios en los bordes', () => {
      const header = BANCOLOMBIA_HEADER.map((name) => `  ${name.toLowerCase()} `);

      expect(checkBankFormat('BANCOLOMBIA', [header, BANCOLOMBIA_ROW]).ok).toBe(true);
    });

    it('Colpatria acepta "Descripción" y "Valor Débito" con tildes y una fecha como Date', () => {
      expect(checkBankFormat('COLPATRIA', [COLPATRIA_HEADER, COLPATRIA_ROW])).toMatchObject({ ok: true, headerRow: 1, dataRows: 1 });
    });

    it('Colpatria colapsa espacios repetidos y cambia "�" por O', () => {
      const header = ['ID  Movimiento', 'Naturaleza', 'Fecha', 'Descripci�n', 'Valor   D�bito', 'Valor Crédito'];

      // "D�bito" queda "DOBITO": la sustitución solo arregla la "ó" perdida.
      expect(checkBankFormat('COLPATRIA', [header, COLPATRIA_ROW]).missingColumns).toEqual(['VALOR DEBITO']);
    });

    it('Davivienda reconstruye el texto ";" partido por comas en dos celdas y salta la fila de título', () => {
      expect(checkBankFormat('DAVIVIENDA', DAVIVIENDA_ROWS)).toMatchObject({ ok: true, headerRow: 2, dataRows: 2 });
    });

    it('Davivienda también sirve con el encabezado ya separado en celdas (sin ";")', () => {
      const header = ['TRN', 'COMERCIO', 'F VALE', 'AUTORIZACION', 'TERMINAL', 'VLR TOTAL', 'VLR ABONO'];

      expect(checkBankFormat('DAVIVIENDA', [header, ['6', '13970884', '20260703', '317', '000B0RBF', 113713, 109432]])).toMatchObject({
        ok: true,
        headerRow: 1,
        dataRows: 1,
      });
    });

    it('Caja Social (QR) con el encabezado ";" y el valor "131.600,00" partido en dos celdas', () => {
      expect(checkBankFormat('CAJA_SOCIAL', CAJA_SOCIAL_ROWS)).toMatchObject({ ok: true, headerRow: 1, dataRows: 1 });
    });

    it('Rappi encuentra el encabezado en la fila 3, debajo de las filas de grupos', () => {
      expect(checkBankFormat('RAPPI', RAPPI_ROWS)).toMatchObject({ ok: true, headerRow: 3, dataRows: 2 });
    });

    it('Rappi por ID de pago acepta tildes ("ID de la órden", "Tipo de transacción") con el encabezado en la fila 2', () => {
      expect(checkBankFormat('RAPPI_PAGO', RAPPI_PAGO_ROWS)).toMatchObject({ ok: true, headerRow: 2, dataRows: 1 });
    });
  });

  describe('reportes que no sirven', () => {
    it('un reporte de otro banco no pasa y lista todo lo que le falta a la fila más parecida', () => {
      const check = checkBankFormat('BANCOLOMBIA', RAPPI_ROWS);

      expect(check.ok).toBe(false);
      expect(check.reason).toBe(
        'No parece un reporte de Bancolombia ("Reporte Conciliar"): no se encontró el encabezado con las columnas obligatorias.',
      );
      expect(check.missingColumns).toEqual([
        'CODIGO ESTABLECIMIENTO',
        'FECHA DE TRANSACCION',
        'VALOR TOTAL',
        'VALOR NETO',
        'CODIGO AUTORIZACION',
        'NO TERMINAL',
      ]);
      expect(check.headerRow).toBeNull();
      expect(check.dataRows).toBe(0);
    });

    it('cada reporte de ejemplo solo pasa con su banco', () => {
      const samples: Record<string, SheetRow[]> = {
        BANCOLOMBIA: [BANCOLOMBIA_HEADER, BANCOLOMBIA_ROW],
        COLPATRIA: [COLPATRIA_HEADER, COLPATRIA_ROW],
        DAVIVIENDA: DAVIVIENDA_ROWS,
        CAJA_SOCIAL: CAJA_SOCIAL_ROWS,
        RAPPI: RAPPI_ROWS,
        RAPPI_PAGO: RAPPI_PAGO_ROWS,
      };
      const banks = Object.keys(samples);

      for (const sample of banks) {
        const passes = banks.filter((bank) => checkBankFormat(bank, samples[sample]).ok);
        expect(passes, `muestra de ${sample}`).toEqual([sample]);
      }
    });

    it('un reporte que no es de ningún banco no pasa con ninguno', () => {
      for (const bank of ['BANCOLOMBIA', 'COLPATRIA', 'DAVIVIENDA', 'CAJA_SOCIAL', 'RAPPI', 'RAPPI_PAGO']) {
        expect(checkBankFormat(bank, OTHER_REPORT).ok, bank).toBe(false);
      }
    });

    it('con "scan" lista las columnas que faltan en el encabezado casi completo', () => {
      const header = BANCOLOMBIA_HEADER.filter((name) => name !== 'VALOR NETO' && name !== 'NO TERMINAL');

      const check = checkBankFormat('BANCOLOMBIA', [['Título'], header, BANCOLOMBIA_ROW]);

      expect(check.ok).toBe(false);
      expect(check.missingColumns).toEqual(['VALOR NETO', 'NO TERMINAL']);
    });

    it('con "first" juzga solo la primera fila con datos y lista lo que le falta', () => {
      const header = COLPATRIA_HEADER.filter((name) => name !== 'Valor Crédito');

      const check = checkBankFormat('COLPATRIA', [blank(), header, COLPATRIA_ROW]);

      expect(check).toMatchObject({ ok: false, headerRow: null, missingColumns: ['VALOR CREDITO'] });
    });

    it('con "first" un encabezado completo debajo de una fila de título no sirve', () => {
      const check = checkBankFormat('COLPATRIA', [['Extracto Colpatria'], COLPATRIA_HEADER, COLPATRIA_ROW]);

      expect(check.ok).toBe(false);
      expect(check.missingColumns).toEqual(['ID MOVIMIENTO', 'NATURALEZA', 'FECHA', 'DESCRIPCION', 'VALOR DEBITO', 'VALOR CREDITO']);
    });

    it('con "marker" la fila con COMERCIO debe traer las demás obligatorias', () => {
      const rows: SheetRow[] = [['TRN;COMERCIO;F VALE;TERMINAL;VLR TOTAL'], ['6;13970884;20260703;000B0RBF;113713']];

      const check = checkBankFormat('DAVIVIENDA', rows);

      expect(check).toMatchObject({ ok: false, headerRow: null, missingColumns: ['VLR ABONO', 'AUTORIZACION'] });
    });

    it('con "marker" sin la columna marcador faltan todas las obligatorias', () => {
      const check = checkBankFormat('CAJA_SOCIAL', DAVIVIENDA_ROWS);

      expect(check.ok).toBe(false);
      expect(check.missingColumns).toEqual(['FECHA_TRANSACCION', 'CODIGO_UNICO_REAL', 'VALOR_VENTA', 'NUMERO_APROBACION']);
    });

    it('un encabezado más allá de la fila 20 no se encuentra', () => {
      const titles: SheetRow[] = Array.from({ length: 20 }, (_, i) => [`Título ${i + 1}`]);

      const check = checkBankFormat('BANCOLOMBIA', [...titles, BANCOLOMBIA_HEADER, BANCOLOMBIA_ROW]);

      expect(check.ok).toBe(false);
      expect(check.headerRow).toBeNull();
    });

    it('un encabezado justo en la fila 20 sí se encuentra', () => {
      const titles: SheetRow[] = Array.from({ length: 19 }, (_, i) => [`Título ${i + 1}`]);

      expect(checkBankFormat('BANCOLOMBIA', [...titles, BANCOLOMBIA_HEADER, BANCOLOMBIA_ROW])).toMatchObject({
        ok: true,
        headerRow: 20,
      });
    });

    it('un encabezado sin filas de datos debajo no sirve', () => {
      expect(checkBankFormat('RAPPI', [...RAPPI_ROWS.slice(0, 3), blank()])).toEqual({
        ok: false,
        reason: 'El archivo no trae filas debajo del encabezado.',
        missingColumns: [],
        headerRow: 3,
        dataRows: 0,
      });
    });

    it('un archivo sin filas está vacío y le faltan todas las columnas', () => {
      const check = checkBankFormat('COLPATRIA', []);

      expect(check).toEqual({
        ok: false,
        reason: 'El archivo está vacío.',
        missingColumns: ['ID MOVIMIENTO', 'NATURALEZA', 'FECHA', 'DESCRIPCION', 'VALOR DEBITO', 'VALOR CREDITO'],
        headerRow: null,
        dataRows: 0,
      });
    });

    it('un archivo con solo filas en blanco también está vacío', () => {
      expect(checkBankFormat('DAVIVIENDA', [blank(), blank()]).reason).toBe('El archivo está vacío.');
    });
  });

  it('un banco sin regla pasa sin revisar, aunque el archivo esté vacío', () => {
    expect(checkBankFormat('DIDI', [])).toEqual({ ok: true, reason: null, missingColumns: [], headerRow: null, dataRows: 0 });
  });
});
