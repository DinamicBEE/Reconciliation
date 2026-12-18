import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { SKIP_HTTP_ERROR_ALERT } from '../../../core/interceptors/http-error-alert.interceptor';
import { CaptureStatus, FolioRange } from '../../sales-dashboard/data/sales-api.service';

/** Días máximos que aceptan los resúmenes de captura y de NetSuite. */
export const LOG_MAX_DAYS = 31;

/**
 * Dónde no coinciden dos niveles del día (DED 7.29): capturado < declarado, contabilizado < capturado
 * o el origen omitió folios.
 */
export type CaptureGap = 'CAPTURE' | 'ACCOUNTING' | 'FOLIO_GAP';

/** Documentos del día por estado de la carga a NetSuite. */
export interface CaptureNetsuiteStates {
  pending: number;
  inProcess: number;
  posted: number;
  postedWithWarning: number;
  failed: number;
  excluded: number;
}

/**
 * Fila de `GET /sales/captures/summary`: una tienda y un día de negocio.
 *
 * @see docs/codigo/ventas.md#servicio-de-folios
 */
export interface CaptureDaySummary {
  ubicacionId: number;
  businessDate: string; // yyyy-MM-dd
  runCount: number;
  lastRunId: number;
  lastStatus: CaptureStatus;
  lastRunAt: string;
  lastError: string | null;
  declaredCount: number | null; // null si Facturiza no declaró
  capturedCount: number;
  capturedAmount: number;
  difference: number | null; // declarados menos guardados; null sin declaración
  sentCount: number;
  sentAmount: number;
  accountedCount: number;
  accountedAmount: number;
  netsuite: CaptureNetsuiteStates;
  gaps: CaptureGap[];
  openIssues: number;
  /** Folios no recibidos según la última corrida que leyó el día completo; `null` no es 0. */
  notReceivedFolios: number | null;
  /** Un rango por serie (prefijo y tipo), unificado de todas las corridas del día. */
  folioRanges: FolioRange[];
}

/** Fila de `GET /netsuite/sales/summary`: documentos de una tienda y un día por estado de integración. */
export interface PostingDaySummary {
  locationId: number | null;
  locationName: string | null;
  businessDate: string;
  pending: number;
  sent: number;
  posted: number;
  postedWithWarning: number;
  failed: number;
  excluded: number;
  total: number;
}

export type BatchStatus = 'PENDING' | 'QUEUED' | 'PROCESSING' | 'OK' | 'PARTIAL' | 'ERROR';
export type DocumentResult = 'POSTED' | 'POSTED_WITH_WARNING' | 'SKIPPED' | 'FAILED';
export type DocumentIntegrationStatus = 'PENDING' | 'SENT' | 'POSTED' | 'POSTED_WITH_WARNING' | 'FAILED' | 'EXCLUDED';
export type SendRequestStatus = 'OPEN' | 'DONE' | 'SKIPPED' | 'ERROR';

export interface BatchCounts {
  count: number | null;
  amount: number | null;
}

/** Lote de envío a NetSuite (`GET /netsuite/sales/batches`). */
export interface SaleBatch {
  batchId: string;
  locationId: number | null;
  locationName: string | null;
  businessDate: string;
  sequenceNumber: number;
  status: BatchStatus;
  documentCount: number;
  totalAmount: number | null;
  attempts: number;
  posted: BatchCounts | null;
  skipped: BatchCounts | null;
  failed: BatchCounts | null;
  cashSales: string[] | null;
  error: { code: string | null; type: string | null; message: string | null; path: string | null } | null;
  createdAt: string;
  finishedAt: string | null;
}

/** Documento de un lote (`GET /netsuite/sales/batches/{batchId}`). */
export interface SaleBatchDocument {
  documentId: number;
  prefix: string;
  folio: string;
  result: DocumentResult | null;
  cashSale: string | null;
  code: string | null;
  type: string | null;
  message: string | null;
  netsuiteCode: string | null;
  currentStatus: DocumentIntegrationStatus | null;
}

export interface SaleBatchDetail {
  batch: SaleBatch;
  documentTotal: number;
  documents: SaleBatchDocument[];
}

/** Venta que no se envía a NetSuite (`GET /netsuite/sales/excluded`). */
export interface ExcludedSale {
  documentId: number;
  locationId: number | null;
  locationName: string | null;
  businessDate: string;
  prefix: string;
  folio: string;
  docType: number;
  total: number;
  status: DocumentIntegrationStatus;
  code: string | null;
  message: string | null;
  referencePrefix: string | null;
  referenceFolio: string | null;
  originalCaptured: boolean | null;
  originalCashSale: string | null;
}

/** Solicitud de envío que dejó un reproceso (`GET /netsuite/sales/requests`). */
export interface SendRequest {
  id: number;
  locationId: number | null;
  locationName: string | null;
  businessDate: string;
  requestedBy: string | null;
  status: SendRequestStatus;
  reopenFailed: boolean;
  rounds: number;
  attempts: number;
  lastResult: string | null;
  batchId: string | null;
  message: string | null;
  requestedAt: string;
  finishedAt: string | null;
}

/** Filtro común: rango de días (`yyyy-MM-dd`) y tienda opcional. */
export interface LogRangeFilter {
  dateFrom: string;
  dateTo: string;
  locationId?: number | null;
}

/**
 * Bitácoras de captura y de carga a NetSuite.
 *
 * @remarks Captura pide `view_dashboard`; `/netsuite/sales/*`, `send_netsuite_sales`. Sin alerta genérica: cada pantalla muestra su error.
 * @see docs/codigo/bitacoras.md#endpoints
 */
@Injectable({ providedIn: 'root' })
export class LogsApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  /** Listado de días de la bitácora de captura (hasta {@link LOG_MAX_DAYS} días). */
  captureSummary(filter: LogRangeFilter): Observable<CaptureDaySummary[]> {
    const params = toParams({ dateFrom: filter.dateFrom, dateTo: filter.dateTo, ubicacionId: filter.locationId });
    return this.http.get<CaptureDaySummary[]>(`${this.apiUrl}/sales/captures/summary`, { params, context: skipAlert() });
  }

  /** Resumen de la carga a NetSuite por tienda y día (hasta {@link LOG_MAX_DAYS} días). */
  postingSummary(filter: LogRangeFilter): Observable<PostingDaySummary[]> {
    return this.http.get<PostingDaySummary[]>(`${this.apiUrl}/netsuite/sales/summary`, {
      params: toParams({ ...filter }),
      context: skipAlert(),
    });
  }

  /** Lotes de una tienda y un día, el más reciente primero. */
  batches(locationId: number | null, businessDate: string): Observable<SaleBatch[]> {
    const params = toParams({ locationId, businessDate, limit: 50 });
    return this.http.get<SaleBatch[]>(`${this.apiUrl}/netsuite/sales/batches`, { params, context: skipAlert() });
  }

  /** Detalle de un lote con sus documentos. */
  batch(batchId: string): Observable<SaleBatchDetail> {
    return this.http.get<SaleBatchDetail>(`${this.apiUrl}/netsuite/sales/batches/${encodeURIComponent(batchId)}`, { context: skipAlert() });
  }

  /** Ventas que no se envían a NetSuite en el rango (máximo 1000). */
  excluded(filter: LogRangeFilter): Observable<ExcludedSale[]> {
    const params = toParams({ ...filter, limit: 1000 });
    return this.http.get<ExcludedSale[]>(`${this.apiUrl}/netsuite/sales/excluded`, { params, context: skipAlert() });
  }

  /** Solicitudes de envío de un reproceso; el back filtra por un solo día, no por rango. */
  requests(locationId: number | null, businessDate: string | null): Observable<SendRequest[]> {
    const params = toParams({ locationId, businessDate, limit: 200 });
    return this.http.get<SendRequest[]>(`${this.apiUrl}/netsuite/sales/requests`, { params, context: skipAlert() });
  }
}

/** Texto del error de una bitácora; el 403 nombra el permiso que pide el endpoint. */
export function describeLogError(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 403) {
      const permission = (err.url ?? '').includes('/netsuite/') ? 'send_netsuite_sales' : 'view_dashboard';
      return `Tu cuenta no tiene el permiso para consultar esta bitácora (${permission}).`;
    }
    if (err.status === 0) return 'No se pudo conectar con el servidor. Intenta de nuevo.';
    const detail = err.error?.detail;
    if (typeof detail === 'string' && detail) return detail;
  }
  return 'No se pudo cargar la bitácora. Intenta de nuevo.';
}

function toParams(values: Record<string, string | number | null | undefined>): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') params = params.set(key, value);
  }
  return params;
}

function skipAlert(): HttpContext {
  return new HttpContext().set(SKIP_HTTP_ERROR_ALERT, true);
}
