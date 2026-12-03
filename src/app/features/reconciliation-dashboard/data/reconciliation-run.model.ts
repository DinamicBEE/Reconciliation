/**
 * Estado de una corrida completa; `pendiente` significa que aún no termina (`por_conciliar` en el backend).
 *
 * @remarks `desconciliacion_pendiente` y `error_reversion` son del flujo "Desconciliar" (CU10) y hoy viven en el front.
 * @see docs/codigo/conciliacion.md#desconciliar
 */
export type ReconciliationRunStatus =
  | 'conciliado'
  | 'pendiente'
  | 'desconciliacion_pendiente'
  | 'error_reversion'
  | 'desconciliado';

/** Estados que conoce el backend (catálogo `reconciliation-statuses`); los únicos que se filtran en el servidor. */
export type BackendRunStatus = 'conciliado' | 'pendiente' | 'desconciliado';

/** Conciliación (corrida) de una empresa, un restaurante y un periodo: POS contra banco. */
export interface ReconciliationRun {
  id: string; // id del backend en texto: va en la URL (/conciliacion/:runId)
  code: string; // código que muestra el portal: 'CON-0011'
  createdAt: string; // ISO con hora (o 'yyyy-MM-dd') — "Fecha" de la tabla: cuándo se creó la conciliación
  companyName: string; // Empresa (subsidiaria)
  storeName: string; // Restaurante (tienda / ubicación)
  periodStart: string; // 'yyyy-MM-dd'
  periodEnd: string; // 'yyyy-MM-dd'
  status: ReconciliationRunStatus;
  comments: string; // Comentarios de la tabla ('' = sin comentarios)
  salesCount: number; // ventas que abarca la conciliación
}

/** Datos del modal "Nueva conciliación" (`POST /reconciliations`); la empresa la deduce el backend de la tienda. */
export interface NewReconciliationRunInput {
  storeId: number;
  periodStart: string; // 'yyyy-MM-dd'
  periodEnd: string; // 'yyyy-MM-dd'
  /** Banco o canal (`code` de `GET /reconciliations/banks`); obligatorio en el back. */
  bank: string;
}

/** Evento del historial de una conciliación (desconciliación y ajustes de línea posteriores). */
export type RunHistoryEventType =
  | 'desconciliacion_solicitada'
  | 'error_reversion'
  | 'reintento_reversion'
  | 'desconciliada'
  | 'linea_resuelta';

/** Entrada del historial: quién, cuándo y, si aplica, el motivo o el detalle. */
export interface RunHistoryEvent {
  id: string;
  type: RunHistoryEventType;
  at: string; // instante ISO
  user: string; // nombre visible de quien lo hizo ('Sistema' para la reversión)
  reason: string; // motivo capturado ('' si no aplica)
  detail: string; // dato adicional: referencia de la línea, error de la reversión… ('' si no aplica)
}
