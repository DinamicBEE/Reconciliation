import { toIsoDate } from '../../../shared/utils/iso-date.util';
import { ReconciliationRun, ReconciliationRunStatus, RunHistoryEventType } from './reconciliation-run.model';

/** Etiqueta visible de cada {@link ReconciliationRunStatus}. */
export const RECONCILIATION_RUN_STATUS_LABEL: Record<ReconciliationRunStatus, string> = {
  conciliado: 'Conciliado',
  pendiente: 'Pendiente',
  desconciliacion_pendiente: 'Desconciliación pendiente',
  error_reversion: 'Error de reversión',
  desconciliado: 'Desconciliado',
};

/** Etiqueta de cada evento del historial de una corrida. */
export const RUN_HISTORY_EVENT_LABEL: Record<RunHistoryEventType, string> = {
  desconciliacion_solicitada: 'Desconciliación solicitada',
  error_reversion: 'Error de reversión',
  reintento_reversion: 'Reintento de reversión',
  desconciliada: 'Desconciliada',
  linea_resuelta: 'Línea gestionada',
};

/** Indica si la fila ofrece "Desconciliar": solo una corrida `conciliado`. */
export function canDesconciliar(run: ReconciliationRun): boolean {
  return run.status === 'conciliado';
}

/** Indica si se puede reintentar la reversión: solo tras un "Error de reversión". */
export function canRetryReversal(run: ReconciliationRun): boolean {
  return run.status === 'error_reversion';
}

/** Indica si las líneas del cruce se pueden gestionar: pendiente de confirmar o ya desconciliada. */
export function canEditLines(run: ReconciliationRun): boolean {
  return run.status === 'pendiente' || run.status === 'desconciliado';
}

/** Indica si la fila ofrece "Descargar": la corrida terminó y no tiene una reversión en curso. */
export function canDownload(run: ReconciliationRun): boolean {
  return run.status !== 'pendiente' && run.status !== 'desconciliacion_pendiente';
}

/** Día local de creación (`yyyy-MM-dd`); `createdAt` llega como instante ISO o ya como día. */
export function createdDay(run: ReconciliationRun): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(run.createdAt) ? run.createdAt : toIsoDate(new Date(run.createdAt));
}

function escapeCsv(value: string): string {
  return /[",\n;]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Arma el CSV de "Descargar" de una corrida: encabezado y una fila con sus datos generales.
 *
 * @see docs/codigo/conciliacion.md#corridas
 */
export function buildRunCsv(run: ReconciliationRun): string {
  const header = ['Fecha de creación', 'Empresa', 'Restaurante', 'Periodo inicio', 'Periodo fin', 'Estatus', 'Ventas'];
  const row = [
    createdDay(run),
    run.companyName,
    run.storeName,
    run.periodStart,
    run.periodEnd,
    RECONCILIATION_RUN_STATUS_LABEL[run.status],
    String(run.salesCount),
  ];
  return [header, row].map((cells) => cells.map(escapeCsv).join(',')).join('\n');
}
