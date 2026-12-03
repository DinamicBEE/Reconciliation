import { CaptureRun, CaptureStatus, FolioRange } from './sales-api.service';

/** Texto y color de `nz-tag` del resultado de una corrida. */
export const CAPTURE_STATUS_META: Record<CaptureStatus, { label: string; color: string }> = {
  OK: { label: 'Completa', color: 'success' },
  INCOMPLETE: { label: 'Incompleta', color: 'warning' },
  ERROR: { label: 'Con error', color: 'error' },
  RUNNING: { label: 'En curso', color: 'blue' },
};

/**
 * Quién lanzó la corrida, a partir de `createdBy` del back.
 *
 * @returns El texto tal cual si el formato no es uno de los conocidos.
 */
export function captureOriginLabel(createdBy: string): string {
  if (createdBy === 'SERVICIO:captura-en-vivo') return 'Captura en vivo';
  if (createdBy === 'SERVICIO:captura-nocturna') return 'Captura nocturna';
  const manual = /^MANUAL:(.+)$/.exec(createdBy);
  return manual ? `Manual (${manual[1].trim()})` : createdBy;
}

/** Tipo de documento de una serie de folios. */
export function folioDocTypeLabel(docType: number): string {
  if (docType === 1) return 'Factura';
  if (docType === 2) return 'Nota crédito';
  return `Tipo ${docType}`;
}

/** Folios no recibidos de la corrida; `null` si ninguna serie se leyó completa. */
export function missingFolios(run: CaptureRun): number | null {
  const counts = run.folioRanges.map((range: FolioRange) => range.missingCount).filter((n): n is number => n !== null);
  return counts.length === 0 ? null : counts.reduce((sum, n) => sum + n, 0);
}
