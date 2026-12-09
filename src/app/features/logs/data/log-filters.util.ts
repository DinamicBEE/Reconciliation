import { LOG_MAX_DAYS } from './logs-api.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Rango con el que abre una bitácora: los últimos 7 días, hoy incluido. */
export function defaultLogRange(today = new Date()): Date[] {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return [new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6), end];
}

/** Días del rango, ambos extremos incluidos; 0 si falta alguno. */
export function rangeDays(range: readonly Date[] | null): number {
  if (!range || range.length !== 2 || !range[0] || !range[1]) return 0;
  return Math.round((range[1].getTime() - range[0].getTime()) / DAY_MS) + 1;
}

/** Aviso del rango que el back rechazaría (vacío o de más de {@link LOG_MAX_DAYS} días); `null` si es válido. */
export function rangeError(range: readonly Date[] | null): string | null {
  const days = rangeDays(range);
  if (days === 0) return 'Elige el rango de días.';
  if (days > LOG_MAX_DAYS) return `El rango acepta como máximo ${LOG_MAX_DAYS} días; elige uno más corto.`;
  return null;
}
