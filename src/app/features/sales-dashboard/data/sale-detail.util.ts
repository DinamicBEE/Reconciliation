import { parseIsoDate, toIsoDate } from '../../../shared/utils/iso-date.util';
import { DianCode, IntegrationStatus, SaleDetail, SaleIntegration } from './sales-api.service';

// Tributos más comunes del catálogo 23 de la DIAN; un código nuevo se muestra tal cual.
const DIAN_TAX_NAMES: Record<string, string> = {
  '01': 'IVA',
  '02': 'IC',
  '03': 'ICA',
  '04': 'INC',
  '22': 'Impuesto a las bolsas',
};

/**
 * Documento del cliente para el panel: tipo, número y dígito de verificación (NIT).
 *
 * @see docs/codigo/ventas.md#detalle-de-venta
 */
export function customerDocumentLabel(customer: NonNullable<SaleDetail['customer']>): string {
  const number = customer.checkDigit ? `${customer.document}-${customer.checkDigit}` : customer.document;
  return customer.documentType ? `${customer.documentType.description} ${number}` : number;
}

/** Códigos DIAN como "10 Efectivo, 48 Tarjeta Crédito"; `'—'` si no hay. */
export function dianCodesLabel(codes: readonly DianCode[]): string {
  return codes.length ? codes.map((c) => `${c.code} ${c.description}`).join(', ') : '—';
}

/** Franquicia y adquirente de un pago con tarjeta; `'—'` si no es tarjeta. */
export function cardLabel(cardNetwork: string | null, acquirer: string | null): string {
  return [cardNetwork, acquirer].filter(Boolean).join(' · ') || '—';
}

/** Nombre del tributo DIAN (catálogo 23) con su código. */
export function taxLabel(code: string): string {
  const name = DIAN_TAX_NAMES[code];
  return name ? `${name} (${code})` : code;
}

// Tipos de resultado de NetSuite (DED 7.29 y 7.32): quién actúa ante cada uno.
const RESULT_TYPE_LABEL: Record<string, string> = {
  recoverable: 'Recuperable (se reintenta solo)',
  functional: 'Funcional (requiere acción del administrador)',
  support: 'De soporte (requiere atención de soporte)',
  warning: 'Advertencia',
  skipped: 'Omitida',
  excluded: 'Excluida',
};

/** Texto del `resultType` de NetSuite; un tipo nuevo sale tal cual y `null` sin tipo. */
export function resultTypeLabel(type: string | null): string | null {
  return type ? (RESULT_TYPE_LABEL[type] ?? type) : null;
}

/** Quién actúa ante un error de NetSuite y qué debe hacer. */
export interface IntegrationIssue {
  severity: 'error' | 'warning';
  /** "Requiere acción del administrador", "Requiere atención de soporte" o "Se reintentará solo". */
  title: string;
  /** Dato que falta; `null` si el código no apunta a uno concreto. */
  missingData: string | null;
  action: string;
  code: string | null;
}

type IssueKind = 'functional' | 'support' | 'recoverable';

// Espejo de ErrorGuidance del back (contrato de lotes de NetSuite); un código nuevo usa el tipo.
const CODE_GUIDANCE: Record<string, { kind: IssueKind; missingData: string | null; action: string }> = {
  INVALID_BATCH: { kind: 'support', missingData: 'Estructura del lote (el motivo dice el dato que falta o no es válido)', action: 'Corregir el envío y reprocesar el día' },
  UNSUPPORTED_CONTRACT_VERSION: { kind: 'support', missingData: 'Versión del contrato del lote', action: 'Revisar la versión que envía el backend' },
  BATCH_TOO_LARGE: { kind: 'support', missingData: 'Tamaño del lote', action: 'Reenviar el lote partido, con un identificador por cada parte' },
  CONFIG_INCOMPLETE: { kind: 'functional', missingData: 'Registro de configuración activo o cuenta puente de ventas en NetSuite', action: 'Completar la configuración en NetSuite y reprocesar el día' },
  STORE_NOT_MAPPED: { kind: 'functional', missingData: 'Homologación de la tienda (storeId) a una ubicación activa de NetSuite', action: 'Homologar la tienda en NetSuite y reprocesar el día' },
  GENERIC_CUSTOMER_MISSING: { kind: 'functional', missingData: 'Cliente genérico de la ubicación en NetSuite', action: 'Configurar el cliente genérico en NetSuite y reprocesar el día' },
  PREFIX_NOT_MAPPED: { kind: 'functional', missingData: 'Prefijo fiscal del documento en su ubicación', action: 'Corregir la homologación del prefijo y reprocesar el día' },
  ITEM_NOT_FOUND: { kind: 'functional', missingData: 'Artículo de una línea (no existe o está inactivo en NetSuite)', action: 'Dar de alta o activar el artículo en NetSuite y reprocesar el día' },
  TIP_CONFIG_MISSING: { kind: 'functional', missingData: 'Artículo o tercero de la propina en la configuración de NetSuite', action: 'Completar la configuración de la propina y reprocesar el día' },
  CREDIT_NOTE_NOT_POSTED: { kind: 'support', missingData: 'Nota crédito enviada a NetSuite, que no la contabiliza', action: 'Avisar a soporte' },
  AMBIGUOUS_CASH_SALE: { kind: 'support', missingData: 'Dos Cash Sales del mismo cliente, ubicación y día', action: 'Avisar a soporte' },
  USAGE_LIMIT_REACHED: { kind: 'recoverable', missingData: null, action: '' },
  PROCESSING_INTERRUPTED: { kind: 'recoverable', missingData: null, action: '' },
  INTERNAL_ERROR: { kind: 'support', missingData: null, action: '' },
};

const KIND_DEFAULT: Record<IssueKind, { severity: IntegrationIssue['severity']; title: string; action: string }> = {
  functional: { severity: 'error', title: 'Requiere acción del administrador', action: 'Corregir el dato que indica el motivo y reprocesar el día' },
  support: { severity: 'error', title: 'Requiere atención de soporte', action: 'Avisar a soporte; no se reintenta hasta corregir la causa' },
  recoverable: {
    severity: 'warning',
    title: 'Se reintentará solo',
    action: 'Se reenvía en el siguiente ciclo programado; si persiste más de un día de negocio, avisar a soporte',
  },
};

const ISSUE_TYPES: readonly string[] = ['functional', 'support', 'recoverable'];
// SENT: ya se reenvió, y el back conserva el código del fallo anterior.
const NO_ISSUE_STATUSES: readonly string[] = ['SENT', 'POSTED', 'POSTED_WITH_WARNING', 'EXCLUDED'];

// Como `ErrorGuidance.escalate` del back: lo recuperable con más de un día de negocio pasa a soporte.
const RETRY_DAYS = 1;
const ESCALATED_ACTION = 'Lleva más de un día de negocio sin resolverse; avisar a soporte';

/**
 * Error de NetSuite que pide acción, con la guía de 7.29 y 7.32; `null` si no hay ninguno.
 * Lo reenviado, contabilizado, excluido o solo advertido no cuenta, aunque traiga código.
 *
 * @param businessDate Día de negocio de la venta (`yyyy-MM-dd`).
 * @see docs/codigo/ventas.md#error-de-integracion
 */
export function integrationIssue(
  integration: SaleIntegration | null | undefined,
  businessDate: string | null | undefined,
  today = new Date(),
): IntegrationIssue | null {
  if (!integration || NO_ISSUE_STATUSES.includes(integration.status.code)) return null;
  const { resultCode: code, resultType: type } = integration;
  const known = code ? CODE_GUIDANCE[code] : undefined;
  const kind = known?.kind ?? issueKindOf(type, integration.status.code === 'FAILED', !!code);
  if (!kind) return null;
  const escalated = kind === 'recoverable' && daysSince(businessDate, today) > RETRY_DAYS;
  const base = KIND_DEFAULT[escalated ? 'support' : kind];
  const action = escalated ? ESCALATED_ACTION : known?.action || base.action;
  return { severity: base.severity, title: base.title, missingData: known?.missingData ?? null, action, code };
}

// Días de calendario; Math.round absorbe un cambio de horario. Sin fecha, 0.
function daysSince(date: string | null | undefined, today: Date): number {
  const from = parseIsoDate(date);
  const to = parseIsoDate(toIsoDate(today));
  return from && to ? Math.round((to.getTime() - from.getTime()) / 86_400_000) : 0;
}

// Código sin guía: manda el tipo; sin tipo, un fallo o un código desconocido es de soporte (como el back).
function issueKindOf(type: string | null, failed: boolean, hasCode: boolean): IssueKind | null {
  if (type && ISSUE_TYPES.includes(type)) return type as IssueKind;
  if (failed) return 'support';
  return hasCode && !type ? 'support' : null;
}

/** Estado para el tag: "Con error" si hay un error que pide acción y el back aún dice otra cosa. */
export function effectiveIntegrationStatus(status: IntegrationStatus | null, issue: IntegrationIssue | null): IntegrationStatus | null {
  if (issue?.severity !== 'error' || status?.code === 'FAILED') return status;
  return { code: 'FAILED', description: 'Con error' };
}
