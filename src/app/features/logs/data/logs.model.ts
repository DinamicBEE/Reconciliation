import { BatchStatus, DocumentIntegrationStatus, DocumentResult, PostingDaySummary, SendRequestStatus } from './logs-api.service';

/** Bitácoras del portal según el DED (§5, CU 13, 7.16 y 7.29); `administracion` usa `GET /audit-log`. */
export type LogKind = 'captura' | 'contabilizacion' | 'replica' | 'intentos';

/** Texto y color de `nz-tag`. */
export interface TagMeta {
  label: string;
  color: string;
}

export type ReplicationStatus = 'publicado' | 'pendiente' | 'error';

/** Fila de la bitácora de réplica de artículos (maqueta: el back aún no la expone). */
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

export const REPLICATION_STATUS_META: Record<ReplicationStatus, TagMeta> = {
  publicado: { label: 'Publicado', color: 'success' },
  pendiente: { label: 'Pendiente', color: 'blue' },
  error: { label: 'Con error', color: 'error' },
};

/** Estado de un día en la carga a NetSuite, calculado con los conteos del resumen. */
export type PostingDayStatus = 'fallas' | 'en_proceso' | 'avisos' | 'contabilizado';

export const POSTING_DAY_STATUS_META: Record<PostingDayStatus, TagMeta> = {
  fallas: { label: 'Con fallas', color: 'error' },
  en_proceso: { label: 'En proceso', color: 'processing' },
  avisos: { label: 'Con avisos', color: 'warning' },
  contabilizado: { label: 'Contabilizado', color: 'success' },
};

/** Las fallas mandan; luego lo que sigue pendiente o enviado; luego los avisos. */
export function postingDayStatus(row: PostingDaySummary): PostingDayStatus {
  if (row.failed > 0) return 'fallas';
  if (row.pending > 0 || row.sent > 0) return 'en_proceso';
  if (row.postedWithWarning > 0) return 'avisos';
  return 'contabilizado';
}

export const BATCH_STATUS_META: Record<BatchStatus, TagMeta> = {
  PENDING: { label: 'Pendiente', color: 'default' },
  QUEUED: { label: 'En cola', color: 'blue' },
  PROCESSING: { label: 'Procesando', color: 'processing' },
  OK: { label: 'Completo', color: 'success' },
  PARTIAL: { label: 'Parcial', color: 'warning' },
  ERROR: { label: 'Con error', color: 'error' },
};

export const DOCUMENT_RESULT_META: Record<DocumentResult, TagMeta> = {
  POSTED: { label: 'Contabilizado', color: 'success' },
  POSTED_WITH_WARNING: { label: 'Con aviso', color: 'warning' },
  SKIPPED: { label: 'Ya estaba', color: 'default' },
  FAILED: { label: 'Fallido', color: 'error' },
};

export const INTEGRATION_STATUS_META: Record<DocumentIntegrationStatus, TagMeta> = {
  PENDING: { label: 'Pendiente', color: 'default' },
  SENT: { label: 'Enviado', color: 'blue' },
  POSTED: { label: 'Contabilizado', color: 'success' },
  POSTED_WITH_WARNING: { label: 'Con aviso', color: 'warning' },
  FAILED: { label: 'Fallido', color: 'error' },
  EXCLUDED: { label: 'Excluido', color: 'default' },
};

export const SEND_REQUEST_STATUS_META: Record<SendRequestStatus, TagMeta> = {
  OPEN: { label: 'Abierta', color: 'processing' },
  DONE: { label: 'Terminada', color: 'success' },
  SKIPPED: { label: 'Omitida', color: 'default' },
  ERROR: { label: 'Con error', color: 'error' },
};

/** Opciones de un select a partir de un mapa de etiquetas. */
export function metaOptions<K extends string>(meta: Record<K, TagMeta>): { value: K; label: string }[] {
  return (Object.keys(meta) as K[]).map((value) => ({ value, label: meta[value].label }));
}
