import { Injectable } from '@angular/core';
import { BankFormatCheck, checkBankFormat, hasBankFormat } from './bank-format.util';

/**
 * Lee la primera hoja del reporte en el navegador y revisa su formato con {@link checkBankFormat}.
 *
 * @remarks Carga `read-excel-file` con import dinámico. Un banco sin regla no se lee: pasa directo al back.
 * @see docs/codigo/conciliacion.md#formato-de-reportes
 */
@Injectable({ providedIn: 'root' })
export class BankFormatReader {
  /** @returns La revisión; nunca rechaza: un archivo ilegible da `ok: false` con el motivo. */
  async check(bank: string, file: File): Promise<BankFormatCheck> {
    if (!hasBankFormat(bank)) return { ok: true, reason: null, missingColumns: [], headerRow: null, dataRows: 0 };
    if (!/\.xlsx$/i.test(file.name)) {
      return { ok: false, reason: 'El reporte debe ser un archivo .xlsx.', missingColumns: [], headerRow: null, dataRows: 0 };
    }
    try {
      // Cede un turno para que se pinte el "Leyendo…" (un reporte puede traer miles de filas).
      await new Promise<void>((resolve) => setTimeout(resolve));
      const { readSheet } = await import('read-excel-file/browser');
      return checkBankFormat(bank, await readSheet(file));
    } catch {
      return { ok: false, reason: 'No se pudo leer el archivo: no es un .xlsx válido.', missingColumns: [], headerRow: null, dataRows: 0 };
    }
  }
}
