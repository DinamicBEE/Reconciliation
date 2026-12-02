import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, reduce } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { SKIP_HTTP_ERROR_ALERT } from '../../../core/interceptors/http-error-alert.interceptor';

/** Tipo de documento de una fila de `GET /sales`. */
export type SaleDocumentType = 'INVOICE' | 'CREDIT_NOTE';

/**
 * Fila de `GET /sales` (Guia_Integracion_Frontend §8.1): un documento, factura o nota crédito.
 *
 * @remarks Los importes llegan como están guardados: en una nota crédito son positivos.
 * @see docs/codigo/ventas.md#api-de-ventas
 */
export interface SaleListItem {
  id: number;
  folio: string; // prefijo + folio
  documentType: SaleDocumentType;
  date: string; // yyyy-MM-dd (fecha de negocio)
  time: string | null; // HH:mm; null en documentos capturados antes de guardar la hora
  store: { id: number; name: string };
  customer: { id: number; document: string; name: string; finalConsumer: boolean } | null;
  // Medio de pago principal (el de mayor monto); null si no hay pagos.
  tenderMedia: { id: number; code: string; description: string; mixed: boolean; paymentCount: number } | null;
  reconciliationStatus: { id: number; code: string; description: string };
  /** Estado con NetSuite (DED 7.7); una nota crédito siempre es `EXCLUDED`. Ausente en backends anteriores. */
  integrationStatus?: IntegrationStatus;
  subtotal: number;
  taxes: number;
  total: number;
}

/** Código del estado de integración con NetSuite (`GET /sales/catalogs/integration-statuses`). */
export type IntegrationStatusCode = 'PENDING' | 'SENT' | 'POSTED' | 'POSTED_WITH_WARNING' | 'FAILED' | 'EXCLUDED';

/** Estado de integración de una venta, o una opción del combo, con su texto para mostrar. */
export interface IntegrationStatus {
  code: IntegrationStatusCode | string;
  description: string;
}

/**
 * Resultado de NetSuite en el detalle de la venta (`GET /sales/{id}`, campo `integration`).
 *
 * @see docs/codigo/ventas.md#integracion-netsuite
 */
export interface SaleIntegration {
  status: IntegrationStatus;
  /** Id interno de la Cash Sale; `null` si aún no se contabiliza y siempre en una nota crédito. */
  netsuiteTransaction: string | null;
  postedAt: string | null; // fecha y hora de Bogotá, sin zona
  /** Código del contrato de NetSuite (`ITEM_NOT_FOUND`…) o de las reglas del DED. */
  resultCode: string | null;
  /** `recoverable`, `functional`, `support`, `warning`, `skipped` o `excluded`. */
  resultType: string | null;
  message: string | null;
}

/**
 * Filtros de `GET /sales`; `page` empieza en 1 y `pageSize` va de 1 a 100.
 *
 * @remarks `store`, `tenderMedia` y `status` son ids de los combos, no códigos ni nombres.
 */
export interface SalesListParams {
  dateFrom?: string; // yyyy-MM-dd
  dateTo?: string;
  /** Subsidiaria: trae las ventas de todas sus tiendas; con `store` de otra subsidiaria no hay resultados. */
  subsidiary?: number;
  store?: number;
  tenderMedia?: number;
  status?: number;
  integrationStatus?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

/** Página de `GET /sales`. */
export interface SalesListPage {
  data: SaleListItem[];
  total: number; // todas las páginas
  page: number;
  pageSize: number;
}

/** Código con su significado según un catálogo DIAN. */
export interface DianCode {
  code: string;
  description: string;
}

/**
 * Detalle de `GET /sales/{id}`: la venta completa del panel "Venta F-xxxxx".
 *
 * @remarks Los importes llegan como están guardados; `lines` viene vacío si aún no se capturaron.
 * @see docs/codigo/ventas.md#detalle-de-venta
 */
export interface SaleDetail {
  id: number;
  folio: string;
  documentType: SaleDocumentType;
  date: string; // yyyy-MM-dd
  time: string | null; // HH:mm:ss
  store: { id: number; name: string };
  reconciliationStatus: { id: number; code: string; description: string };
  /** Ausente en backends anteriores a la integración con NetSuite. */
  integration?: SaleIntegration | null;
  reference: { posCheckNumber: string | null; posFolio: number | null } | null;
  customer: {
    id: number;
    documentType: DianCode | null;
    document: string;
    checkDigit: string | null;
    name: string;
    email: string | null;
    phone: string | null;
    mobilePhone: string | null;
    address: string | null;
    personType: DianCode | null;
    taxRegime: DianCode | null;
    finalConsumer: boolean;
  } | null;
  fiscal: {
    prefix: string | null;
    number: string | null;
    cufe: string | null;
    billedAt: string | null; // fecha y hora de Bogotá, sin zona
    resolutionNumber: string | null;
    dianPaymentMethods: DianCode[];
  } | null;
  lines: {
    seq: number;
    productCode: string | null;
    description: string;
    quantity: number;
    unitPrice: number;
    amount: number;
    taxAmount: number | null;
    taxCode: string | null;
    taxRate: number | null;
  }[];
  payments: {
    seq: number;
    tenderMedia: { id: number; code: string; description: string } | null;
    dianPaymentMethod: DianCode | null;
    amount: number;
    cardNetwork: string | null;
    acquirer: string | null;
    approvalCode: string | null;
    paidAt: string | null;
  }[];
  adjustments: {
    discountTotal: number;
    tipTotal: number;
    otherChargesTotal: number;
    items: { seq: number; kind: string; reason: string | null; percentage: number | null; amount: number }[];
  } | null;
  taxes: { code: string; rate: number; base: number; amount: number }[];
  breakdown: {
    linesTotal: number | null;
    subtotal: number;
    taxes: number;
    charges: number;
    total: number;
    totalPaid: number;
  } | null;
}

/** Máximo `pageSize` que acepta `GET /sales`. */
export const SALES_MAX_PAGE_SIZE = 100;

/**
 * Cuerpo de `POST /sales/capture/jobs` (Capture Service, permiso `capture_sales`).
 *
 * @remarks Idempotente: lo ya capturado cuenta como omitido. Cada ubicación y día es una captura.
 * @see docs/codigo/ventas.md#reprocesar
 */
export interface CaptureRequest {
  ubicacionIds: number[];
  dateFrom: string; // yyyy-MM-dd
  dateTo?: string; // inclusive; omitido = solo dateFrom
}

/**
 * `RUNNING` en curso; al terminar `OK` completo, `INCOMPLETE` alguna ubicación o día quedó
 * incompleto y `ERROR` no se pudo capturar nada.
 */
export type CaptureStatus = 'OK' | 'INCOMPLETE' | 'ERROR' | 'RUNNING';

/** Ubicación y día de una carga que no quedó `OK`. */
export interface CaptureJobProblem {
  ubicacionId: number;
  businessDate: string; // yyyy-MM-dd
  status: CaptureStatus;
  errorMessage: string | null;
}

/**
 * Carga en segundo plano: respuesta de `POST /sales/capture/jobs` (202) y de `GET .../jobs/{jobId}`.
 *
 * @remarks El seguimiento vive en memoria del servicio: tras un reinicio el `jobId` da 404.
 * @see docs/codigo/ventas.md#reprocesar
 */
export interface CaptureJob {
  jobId: string;
  status: CaptureStatus;
  dateFrom: string;
  dateTo: string;
  locationsRequested: number;
  daysRequested: number;
  capturesTotal: number; // ubicaciones × días
  capturesDone: number;
  declaredCount: number; // lo que Facturiza declara en lo ya terminado
  capturedCount: number; // documentos recibidos
  insertedCount: number; // nuevos guardados
  skippedCount: number; // ya existían
  failedCount: number;
  capturedAmount: number;
  requestedBy: string;
  startedAt: string;
  finishedAt: string | null;
  problems: CaptureJobProblem[]; // máximo 100
}

/**
 * Rango de folios que recibió una corrida en una serie (prefijo y tipo de documento).
 *
 * @remarks Los folios no recibidos son un aviso de la numeración del facturador (lo aclara SoftLogic).
 * @see docs/codigo/ventas.md#historial-de-capturas
 */
export interface FolioRange {
  prefix: string;
  docType: number; // 1 factura, 2 nota crédito
  folioMin: number;
  folioMax: number;
  receivedCount: number;
  /** `0` numeración continua; `null` si la corrida solo leyó lo nuevo (captura en vivo). */
  missingCount: number | null;
  /** Rangos no recibidos separados por coma (`197190-197196`); `null` si no hay o la lectura fue parcial. */
  missingRanges: string | null;
}

/**
 * Corrida de captura de una ubicación y un día (`GET /sales/captures`), manual o automática.
 *
 * @see docs/codigo/ventas.md#historial-de-capturas
 */
export interface CaptureRun {
  id: number;
  ubicacionId: number;
  businessDate: string; // yyyy-MM-dd
  status: CaptureStatus;
  declaredCount: number | null; // null si Facturiza no respondió
  capturedCount: number;
  insertedCount: number;
  skippedCount: number;
  failedCount: number;
  capturedAmount: number;
  pages: number;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
  /** `MANUAL:usuario <id>`, `SERVICIO:captura-en-vivo` o `SERVICIO:captura-nocturna`. */
  createdBy: string;
  folioRanges: FolioRange[];
}

/**
 * Cliente de `GET /sales` (Core Service, permiso `view_dashboard`) y del reproceso (`/sales/capture/jobs`).
 *
 * @remarks `GET /sales` solo lee lo ya capturado; traer ventas de Facturiza es `POST /sales/capture/jobs`.
 * @see docs/codigo/ventas.md#api-de-ventas
 */
@Injectable({ providedIn: 'root' })
export class SalesApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  /**
   * Inicia el reproceso en segundo plano (202 al instante) sin la alerta genérica.
   *
   * @returns La carga recién creada; falla con `HttpErrorResponse` (400, 404, 409 otra en curso, 403).
   * @see docs/codigo/ventas.md#reprocesar
   */
  startCaptureJob(request: CaptureRequest): Observable<CaptureJob> {
    return this.http.post<CaptureJob>(`${this.apiUrl}/sales/capture/jobs`, request, { context: skipAlert() });
  }

  /** Avance de una carga (permiso `view_dashboard`); 404 si no existe o el servicio se reinició. */
  captureJob(jobId: string): Observable<CaptureJob> {
    return this.http.get<CaptureJob>(`${this.apiUrl}/sales/capture/jobs/${encodeURIComponent(jobId)}`, { context: skipAlert() });
  }

  /** Corridas de captura de una ubicación y un día, la más reciente primero (permiso `view_dashboard`). */
  captures(ubicacionId: number, date: string): Observable<CaptureRun[]> {
    return this.http.get<CaptureRun[]>(`${this.apiUrl}/sales/captures`, { params: { ubicacionId, date } });
  }

  /** Detalle completo de una venta; `id` es el de la fila de `GET /sales`. 404 si no existe. */
  detail(id: number): Observable<SaleDetail> {
    return this.http.get<SaleDetail>(`${this.apiUrl}/sales/${id}`);
  }

  list(params: SalesListParams): Observable<SalesListPage> {
    return this.http.get<SalesListPage>(`${this.apiUrl}/sales`, { params: toHttpParams(params) });
  }

  /**
   * Recorre todas las páginas de los filtros en páginas de {@link SALES_MAX_PAGE_SIZE}.
   *
   * @remarks Alimenta la exportación CSV; el backend no tiene `GET /sales/export`.
   * @see docs/codigo/ventas.md#exportacion
   */
  listAll(filters: Omit<SalesListParams, 'page' | 'pageSize'>): Observable<SaleListItem[]> {
    const fetchPage = (page: number) => this.list({ ...filters, page, pageSize: SALES_MAX_PAGE_SIZE });
    return fetchPage(1).pipe(
      expand((res) => (res.page * res.pageSize < res.total ? fetchPage(res.page + 1) : EMPTY)),
      reduce((rows, res) => rows.concat(res.data), [] as SaleListItem[]),
    );
  }
}

function toHttpParams(params: SalesListParams): HttpParams {
  let httpParams = new HttpParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    httpParams = httpParams.set(key, String(value));
  }
  return httpParams;
}

function skipAlert(): HttpContext {
  return new HttpContext().set(SKIP_HTTP_ERROR_ALERT, true);
}
