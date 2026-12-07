import {
  AttemptLogEntry,
  CaptureLogEntry,
  CountAmount,
  CoverageStatus,
  LogDocumentError,
  PostingLogEntry,
  ReplicationLogEntry,
} from './logs.model';

// Maqueta de las bitácoras mientras el back no las expone; deterministas por índice (sin Math.random).
// Ver docs/codigo/bitacoras.md#datos-de-maqueta.
const STORES = ['Coctel del Mar Centro', 'Coctel del Mar Norte', 'Hipermar Restaurante', 'Coctel del Mar Chapinero'];
const DAYS = ['2026-11-30', '2026-12-01', '2026-12-02'];

const MISSING_TAX: LogDocumentError = {
  document: 'FE-84291',
  stage: 'Cash Sale',
  reason: 'El impuesto calculado por NetSuite supera la tolerancia',
  missingData: 'Homologación de tributo INC 8 %',
  action: 'Completar la homologación de tributos y reprocesar',
  owner: 'Contabilidad',
};
const MISSING_ITEM: LogDocumentError = {
  document: 'FE-84307',
  stage: 'Cash Sale',
  reason: 'Artículo inexistente en NetSuite',
  missingData: 'Artículo 10452 «Cazuela de mariscos»',
  action: 'Crear el artículo en NetSuite y reprocesar',
  owner: 'Costos',
};
const CAPTURE_TIMEOUT: LogDocumentError = {
  document: 'FE-84315',
  stage: 'Captura',
  reason: 'El facturador no respondió a tiempo',
  missingData: '—',
  action: 'Reprocesar el día desde "Resumen de venta"',
  owner: 'Soporte',
};
const WORK_ORDER: LogDocumentError = {
  document: 'FE-84322',
  stage: 'Orden de trabajo',
  reason: 'Componente sin existencia en la ubicación',
  missingData: 'Existencia de «Camarón 21/25»',
  action: 'Ajustar inventario y reintentar la orden de trabajo',
  owner: 'Costos',
};

function amount(seed: number): number {
  return Math.round((4_200_000 + ((seed * 7919) % 3_100_000)) / 100) * 100;
}

function levels(seed: number, missing: number): { full: CountAmount; less: CountAmount } {
  const count = 180 + ((seed * 37) % 120);
  const total = amount(seed);
  const perDoc = Math.round(total / count);
  return { full: { count, amount: total }, less: { count: count - missing, amount: total - perDoc * missing } };
}

function statusFor(index: number): CoverageStatus {
  return (['completa', 'completa', 'diferencia', 'completa', 'error', 'folios_faltantes'] as const)[index % 6];
}

export const MOCK_CAPTURE_LOG: readonly CaptureLogEntry[] = DAYS.flatMap((day, d) =>
  STORES.map((storeName, s): CaptureLogEntry => {
    const i = d * STORES.length + s;
    const status = statusFor(i);
    const missing = status === 'completa' ? 0 : status === 'folios_faltantes' ? 3 : 1;
    const { full, less } = levels(i, missing);
    const reprocessed = status === 'diferencia';
    return {
      id: `CAP-${day}-${s + 1}`,
      storeName,
      businessDay: day,
      declared: full,
      captured: status === 'completa' ? full : less,
      status,
      errors: status === 'error' || status === 'diferencia' ? [CAPTURE_TIMEOUT] : [],
      reprocessedBy: reprocessed ? 'gabriela.vargas@conciliacion.mx' : null,
      reprocessedAt: reprocessed ? `${day}T22:14:00-05:00` : null,
    };
  }),
);

export const MOCK_POSTING_LOG: readonly PostingLogEntry[] = DAYS.flatMap((day, d) =>
  STORES.map((storeName, s): PostingLogEntry => {
    const i = d * STORES.length + s + 1;
    const status = statusFor(i);
    const missing = status === 'completa' ? 0 : 2;
    const { full, less } = levels(i, missing);
    return {
      id: `CON-${day}-${s + 1}`,
      storeName,
      businessDay: day,
      captured: full,
      sent: full,
      posted: status === 'completa' ? full : less,
      creditNotes: i % 4 === 0 ? 1 : 0,
      status,
      errors: missing ? [MISSING_TAX, i % 2 ? MISSING_ITEM : WORK_ORDER] : [],
    };
  }),
);

const ITEMS = [
  ['10452', 'Cazuela de mariscos'],
  ['10518', 'Ceviche clásico'],
  ['10633', 'Arroz con camarón'],
  ['20107', 'Limonada de coco'],
  ['30021', 'Bono de regalo'],
] as const;

export const MOCK_REPLICATION_LOG: readonly ReplicationLogEntry[] = ITEMS.flatMap(([itemCode, itemName], a) =>
  STORES.slice(0, 3).map((storeName, s): ReplicationLogEntry => {
    const i = a * 3 + s;
    const status = i % 7 === 3 ? 'error' : i % 5 === 4 ? 'pendiente' : 'publicado';
    return {
      id: `REP-${itemCode}-${s + 1}`,
      itemCode,
      itemName,
      storeName,
      status,
      attempts: status === 'error' ? 5 : status === 'pendiente' ? 1 : 1 + (i % 2),
      lastError: status === 'error' ? 'Simphony respondió 409: el artículo está bloqueado por otra sesión de configuración' : null,
      updatedAt: `2026-12-0${1 + (i % 2)}T${String(8 + (i % 10)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}:00-05:00`,
    };
  }),
);

export const MOCK_ATTEMPT_LOG: readonly AttemptLogEntry[] = [
  { id: 'INT-1', reference: 'FE-84291', storeName: STORES[0], stage: 'captura', attempt: 1, at: '2026-12-02T23:05:12-05:00', origin: 'Centro · 02/12 · FE · 84291', target: null, result: 'exito', functionalMessage: 'Documento capturado', technicalMessage: null },
  { id: 'INT-2', reference: 'FE-84291', storeName: STORES[0], stage: 'cash_sale', attempt: 1, at: '2026-12-03T01:10:40-05:00', origin: 'Centro · 02/12 · FE · 84291', target: null, result: 'error', functionalMessage: 'El impuesto calculado supera la tolerancia', technicalMessage: 'TAX_TOLERANCE_EXCEEDED: INC 8 % 12.480 vs 11.200' },
  { id: 'INT-3', reference: 'FE-84291', storeName: STORES[0], stage: 'cash_sale', attempt: 2, at: '2026-12-03T03:10:41-05:00', origin: 'Centro · 02/12 · FE · 84291', target: null, result: 'error', functionalMessage: 'El impuesto calculado supera la tolerancia', technicalMessage: 'TAX_TOLERANCE_EXCEEDED: INC 8 % 12.480 vs 11.200' },
  { id: 'INT-4', reference: 'FE-84307', storeName: STORES[1], stage: 'cash_sale', attempt: 1, at: '2026-12-03T01:11:02-05:00', origin: 'Norte · 02/12 · FE · 84307', target: null, result: 'error', functionalMessage: 'Artículo inexistente en NetSuite', technicalMessage: 'INVALID_KEY_OR_REF: item 10452' },
  { id: 'INT-5', reference: 'FE-84310', storeName: STORES[1], stage: 'cash_sale', attempt: 1, at: '2026-12-03T01:11:15-05:00', origin: 'Norte · 02/12 · FE · 84310', target: 'CS-118204', result: 'exito', functionalMessage: 'Cash Sale creada', technicalMessage: null },
  { id: 'INT-6', reference: 'FE-84310', storeName: STORES[1], stage: 'orden_trabajo', attempt: 1, at: '2026-12-03T01:11:20-05:00', origin: 'Norte · 02/12 · FE · 84310', target: 'OT-55102', result: 'exito', functionalMessage: 'Orden de trabajo completada', technicalMessage: null },
  { id: 'INT-7', reference: 'FE-84322', storeName: STORES[2], stage: 'orden_trabajo', attempt: 1, at: '2026-12-03T01:12:03-05:00', origin: 'Hipermar · 02/12 · FE · 84322', target: null, result: 'error', functionalMessage: 'Componente sin existencia en la ubicación', technicalMessage: 'INSUFFICIENT_STOCK: Camarón 21/25' },
  { id: 'INT-8', reference: 'Lote Norte 02/12', storeName: STORES[1], stage: 'asiento_reclasificacion', attempt: 1, at: '2026-12-03T01:15:44-05:00', origin: 'Norte · 02/12', target: 'JE-90233', result: 'exito', functionalMessage: 'Asiento de reclasificación creado', technicalMessage: null },
  { id: 'INT-9', reference: 'CON-0012', storeName: STORES[0], stage: 'asiento_conciliacion', attempt: 1, at: '2026-12-03T09:42:10-05:00', origin: 'Conciliación CON-0012', target: null, result: 'error', functionalMessage: 'La cuenta bancaria no está homologada', technicalMessage: 'MISSING_BANK_ACCOUNT_MAP: BBVA 0011-0245' },
  { id: 'INT-10', reference: 'CON-0012', storeName: STORES[0], stage: 'asiento_conciliacion', attempt: 2, at: '2026-12-03T10:05:31-05:00', origin: 'Conciliación CON-0012', target: 'JE-90241', result: 'exito', functionalMessage: 'Asiento de conciliación creado', technicalMessage: null },
];

export const LOG_STORES: readonly string[] = STORES;
