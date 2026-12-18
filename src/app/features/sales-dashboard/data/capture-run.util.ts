import { CaptureStatus } from './sales-api.service';

/** Texto y color de `nz-tag` del resultado de la última corrida del día. */
export const CAPTURE_STATUS_META: Record<CaptureStatus, { label: string; color: string }> = {
  OK: { label: 'Completa', color: 'success' },
  INCOMPLETE: { label: 'Incompleta', color: 'warning' },
  ERROR: { label: 'Con error', color: 'error' },
  RUNNING: { label: 'En curso', color: 'blue' },
};

/** Tipo de documento de una serie de folios. */
export function folioDocTypeLabel(docType: number): string {
  if (docType === 1) return 'Factura';
  if (docType === 2) return 'Nota crédito';
  return `Tipo ${docType}`;
}
