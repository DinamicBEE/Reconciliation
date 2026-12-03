/** Fila de la primera hoja tal como la entrega `read-excel-file`. */
export type SheetRow = readonly unknown[];

/** Resultado de revisar el formato de un reporte antes de enviarlo al back. */
export interface BankFormatCheck {
  ok: boolean;
  /** Motivo para el usuario cuando no sirve; `null` si sirve. */
  reason: string | null;
  /** Columnas obligatorias que no aparecen en el encabezado. */
  missingColumns: string[];
  /** Fila (desde 1) del encabezado encontrado; `null` si no se encontró. */
  headerRow: number | null;
  /** Filas con datos debajo del encabezado. */
  dataRows: number;
}

/** Cómo encuentra cada lector del back el encabezado de su reporte. */
type HeaderRule =
  | { kind: 'scan'; maxRow: number } // la primera fila (entre las primeras) que trae todas las obligatorias
  | { kind: 'marker'; marker: string } // la primera fila que trae esa columna; las demás deben estar en ella
  | { kind: 'first' }; // la primera fila con datos

interface BankFormat {
  label: string; // "un reporte de Bancolombia"
  required: readonly string[];
  header: HeaderRule;
  /** Texto pegado separado por ";" en celdas (Excel lo parte en cada coma): se reconstruye la línea. */
  delimited: boolean;
  normalize: (name: string) => string;
}

// Solo mayúsculas (Bancolombia, Davivienda, Caja Social, Rappi) o además sin tildes ni espacios repetidos (Colpatria, Rappi pago).
const upper = (name: string): string => name.trim().toUpperCase();
const plain = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/�/g, 'O')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

/**
 * Formatos aceptados por banco o canal, con las mismas columnas obligatorias que exige su lector en el back.
 *
 * @see docs/codigo/conciliacion.md#formato-de-reportes
 */
const BANK_FORMATS: Record<string, BankFormat> = {
  BANCOLOMBIA: {
    label: 'un reporte de Bancolombia ("Reporte Conciliar")',
    required: ['CODIGO ESTABLECIMIENTO', 'FECHA DE TRANSACCION', 'VALOR TOTAL', 'VALOR NETO', 'CODIGO AUTORIZACION', 'NO TERMINAL'],
    header: { kind: 'scan', maxRow: 20 },
    delimited: false,
    normalize: upper,
  },
  COLPATRIA: {
    label: 'un extracto de Colpatria',
    required: ['ID MOVIMIENTO', 'NATURALEZA', 'FECHA', 'DESCRIPCION', 'VALOR DEBITO', 'VALOR CREDITO'],
    header: { kind: 'first' },
    delimited: false,
    normalize: plain,
  },
  DAVIVIENDA: {
    label: 'un reporte de ventas de Davivienda',
    required: ['COMERCIO', 'F VALE', 'VLR TOTAL', 'VLR ABONO', 'AUTORIZACION', 'TERMINAL'],
    header: { kind: 'marker', marker: 'COMERCIO' },
    delimited: true,
    normalize: upper,
  },
  CAJA_SOCIAL: {
    label: 'un reporte de pagos QR de Caja Social',
    required: ['FECHA_TRANSACCION', 'CODIGO_UNICO_REAL', 'VALOR_VENTA', 'NUMERO_APROBACION'],
    header: { kind: 'marker', marker: 'CODIGO_UNICO_REAL' },
    delimited: true,
    normalize: upper,
  },
  RAPPI: {
    label: 'un consolidado "Ventas por Orden" de Rappi',
    required: [
      'STORE ID',
      'ORDEN ID',
      'ESTADO',
      'FECHA DE CIERRE',
      'VENTAS CON DESCUENTO',
      'USO Y ALQUILER DE PLATAFORMA RAPPI',
      'SUBTOTAL ANTES DE IMPUESTOS',
    ],
    header: { kind: 'scan', maxRow: 20 },
    delimited: false,
    normalize: upper,
  },
  RAPPI_PAGO: {
    label: 'un reporte de Rappi por ID de pago',
    required: [
      'ID DE LA ORDEN',
      'ID DE LA TIENDA',
      'FECHA DE CREACION ORDEN',
      'ESTADO DE LA ORDEN',
      'TIPO DE TRANSACCION',
      'VENTA BRUTA',
      'USO Y ALQUILER DE PLATAFORMA RAPPI',
      'SUBTOTAL ANTES DE IMPUESTOS',
      'VALOR NETO',
    ],
    header: { kind: 'scan', maxRow: 20 },
    delimited: false,
    normalize: plain,
  },
};

/** `true` si el front sabe revisar el formato de ese banco o canal. */
export function hasBankFormat(bank: string | null | undefined): boolean {
  return !!bank && bank in BANK_FORMATS;
}

/**
 * Revisa que la primera hoja tenga el encabezado y las columnas que el back exige para ese banco.
 *
 * @remarks Solo el formato: los valores los lee y valida el back. Un banco sin regla pasa sin revisar.
 * @see docs/codigo/conciliacion.md#formato-de-reportes
 */
export function checkBankFormat(bank: string, rows: readonly SheetRow[]): BankFormatCheck {
  const format = BANK_FORMATS[bank];
  if (!format) return { ok: true, reason: null, missingColumns: [], headerRow: null, dataRows: 0 };

  const lines = rows.map((row) => (format.delimited ? delimitedFields(row) : row.map(cellText)));
  const header = findHeader(lines, format);
  if (header.index === null) {
    const missing = header.missing.length ? header.missing : [...format.required];
    const reason = lines.some((line) => !isBlank(line))
      ? `No parece ${format.label}: no se encontró el encabezado con las columnas obligatorias.`
      : 'El archivo está vacío.';
    return { ok: false, reason, missingColumns: missing, headerRow: null, dataRows: 0 };
  }

  const dataRows = lines.slice(header.index + 1).filter((line) => !isBlank(line)).length;
  if (dataRows === 0) {
    return { ok: false, reason: 'El archivo no trae filas debajo del encabezado.', missingColumns: [], headerRow: header.index + 1, dataRows };
  }
  return { ok: true, reason: null, missingColumns: [], headerRow: header.index + 1, dataRows };
}

function findHeader(lines: readonly string[][], format: BankFormat): { index: number | null; missing: string[] } {
  const rule = format.header;
  let firstMissing: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isBlank(line)) continue;
    if (rule.kind === 'scan' && i + 1 > rule.maxRow) break;
    const names = new Set(line.map((cell) => format.normalize(cell)).filter(Boolean));
    const missing = format.required.filter((column) => !names.has(column));
    if (rule.kind === 'marker') {
      if (!names.has(rule.marker)) continue;
      return missing.length ? { index: null, missing } : { index: i, missing: [] };
    }
    if (rule.kind === 'first') return missing.length ? { index: null, missing } : { index: i, missing: [] };
    if (missing.length === 0) return { index: i, missing: [] };
    // Se reporta lo que le faltó a la fila que más se parece al encabezado.
    if (firstMissing.length === 0 || missing.length < firstMissing.length) firstMissing = missing;
  }
  return { index: null, missing: firstMissing };
}

// Línea reconstruida uniendo las celdas con coma y separada por ";" (como en el back); sin ";" quedan las celdas.
function delimitedFields(row: SheetRow): string[] {
  const cells = row.map(cellText);
  const line = cells.join(',');
  return line.includes(';') ? line.split(';') : cells;
}

function cellText(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return cell.toISOString();
  return String(cell).trim();
}

function isBlank(line: readonly string[]): boolean {
  return line.every((cell) => cell.trim() === '');
}
