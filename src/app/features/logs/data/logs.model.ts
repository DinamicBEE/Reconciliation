/** Bitácoras del portal según el DED (§5, CU 13, 7.16 y 7.29); `administracion` usa `GET /audit-log`. */
export type LogKind = 'captura' | 'contabilizacion' | 'replica' | 'intentos';

/** Conteo e importe de un nivel de cobertura (declarado, capturado, enviado o contabilizado). */
export interface CountAmount {
  count: number;
  amount: number;
}

/** Dónde se rompe la cobertura de un día: todo cuadra, falta algo, hay documentos en error o folios omitidos. */
export type CoverageStatus = 'completa' | 'diferencia' | 'error' | 'folios_faltantes';

/** Documento en error de una bitácora, con el dato que falta, la acción y quién la resuelve (DED §7.29). */
export interface LogDocumentError {
  document: string;
  stage: string;
  reason: string;
  missingData: string;
  action: string;
  owner: string;
}

/** Fila de la bitácora de captura: lo que el facturador declara contra lo capturado, por ubicación y día. */
export interface CaptureLogEntry {
  id: string;
  storeName: string;
  businessDay: string;
  declared: CountAmount;
  captured: CountAmount;
  status: CoverageStatus;
  errors: LogDocumentError[];
  reprocessedBy: string | null;
  reprocessedAt: string | null;
}

/** Fila de la bitácora de contabilización: capturado, enviado a NetSuite y contabilizado. */
export interface PostingLogEntry {
  id: string;
  storeName: string;
  businessDay: string;
  captured: CountAmount;
  sent: CountAmount;
  posted: CountAmount;
  creditNotes: number;
  status: CoverageStatus;
  errors: LogDocumentError[];
}

export type ReplicationStatus = 'publicado' | 'pendiente' | 'error';

/** Fila de la bitácora de réplica de artículos de NetSuite a Simphony, por artículo y ubicación. */
export interface ReplicationLogEntry {
  id: string;
  itemCode: string;
  itemName: string;
  storeName: string;
  status: ReplicationStatus;
  attempts: number;
  lastError: string | null;
  updatedAt: string;
}

export type AttemptStage = 'captura' | 'cash_sale' | 'orden_trabajo' | 'asiento_reclasificacion' | 'asiento_conciliacion';

/** Intento de una etapa sobre un documento o una conciliación (tabla `stage_attempt` del DED). */
export interface AttemptLogEntry {
  id: string;
  reference: string;
  storeName: string;
  stage: AttemptStage;
  attempt: number;
  at: string;
  origin: string;
  target: string | null;
  result: 'exito' | 'error';
  functionalMessage: string;
  technicalMessage: string | null;
}

/** Texto y color de `nz-tag` de cada estado. */
export const COVERAGE_STATUS_META: Record<CoverageStatus, { label: string; color: string }> = {
  completa: { label: 'Completa', color: 'success' },
  diferencia: { label: 'Con diferencia', color: 'warning' },
  error: { label: 'Con error', color: 'error' },
  folios_faltantes: { label: 'Folios faltantes', color: 'orange' },
};

export const REPLICATION_STATUS_META: Record<ReplicationStatus, { label: string; color: string }> = {
  publicado: { label: 'Publicado', color: 'success' },
  pendiente: { label: 'Pendiente', color: 'blue' },
  error: { label: 'Con error', color: 'error' },
};

export const ATTEMPT_STAGE_LABEL: Record<AttemptStage, string> = {
  captura: 'Captura',
  cash_sale: 'Cash Sale',
  orden_trabajo: 'Orden de trabajo',
  asiento_reclasificacion: 'Asiento de reclasificación',
  asiento_conciliacion: 'Asiento de conciliación',
};
