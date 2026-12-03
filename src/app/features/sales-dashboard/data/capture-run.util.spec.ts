import { CAPTURE_STATUS_META, captureOriginLabel, folioDocTypeLabel, missingFolios } from './capture-run.util';
import { CaptureRun, FolioRange } from './sales-api.service';

function range(overrides: Partial<FolioRange> = {}): FolioRange {
  return {
    prefix: 'FE',
    docType: 1,
    folioMin: 100,
    folioMax: 110,
    receivedCount: 11,
    missingCount: 0,
    missingRanges: null,
    ...overrides,
  };
}

function run(folioRanges: FolioRange[]): CaptureRun {
  return {
    id: 1,
    ubicacionId: 7,
    businessDate: '2026-10-20',
    status: 'OK',
    declaredCount: 11,
    capturedCount: 11,
    insertedCount: 11,
    skippedCount: 0,
    failedCount: 0,
    capturedAmount: 1100,
    pages: 1,
    errorMessage: null,
    startedAt: '2026-10-21T02:00:00',
    finishedAt: '2026-10-21T02:01:00',
    createdBy: 'SERVICIO:captura-nocturna',
    folioRanges,
  };
}

describe('captureOriginLabel', () => {
  it('traduce los servicios automáticos', () => {
    expect(captureOriginLabel('SERVICIO:captura-en-vivo')).toBe('Captura en vivo');
    expect(captureOriginLabel('SERVICIO:captura-nocturna')).toBe('Captura nocturna');
  });

  it('una corrida manual muestra quién la lanzó, sin espacios sobrantes', () => {
    expect(captureOriginLabel('MANUAL:usuario 15')).toBe('Manual (usuario 15)');
    expect(captureOriginLabel('MANUAL:  ana ')).toBe('Manual (ana)');
  });

  it('un formato desconocido sale tal cual', () => {
    expect(captureOriginLabel('SERVICIO:otro')).toBe('SERVICIO:otro');
    expect(captureOriginLabel('MANUAL:')).toBe('MANUAL:');
    expect(captureOriginLabel('')).toBe('');
  });
});

describe('folioDocTypeLabel', () => {
  it('1 es factura, 2 nota crédito y otro tipo lleva su número', () => {
    expect(folioDocTypeLabel(1)).toBe('Factura');
    expect(folioDocTypeLabel(2)).toBe('Nota crédito');
    expect(folioDocTypeLabel(5)).toBe('Tipo 5');
  });
});

describe('missingFolios', () => {
  it('suma los no recibidos de todas las series', () => {
    expect(missingFolios(run([range({ missingCount: 3 }), range({ prefix: 'NC', docType: 2, missingCount: 2 })]))).toBe(5);
  });

  it('ignora las series de lectura parcial (null) si alguna se leyó completa', () => {
    expect(missingFolios(run([range({ missingCount: null }), range({ missingCount: 4 })]))).toBe(4);
  });

  it('con numeración continua devuelve 0', () => {
    expect(missingFolios(run([range()]))).toBe(0);
  });

  it('es null si ninguna serie se leyó completa o no hay series', () => {
    expect(missingFolios(run([range({ missingCount: null })]))).toBeNull();
    expect(missingFolios(run([]))).toBeNull();
  });
});

describe('CAPTURE_STATUS_META', () => {
  it('tiene texto y color para cada estado', () => {
    expect(CAPTURE_STATUS_META.OK).toEqual({ label: 'Completa', color: 'success' });
    expect(CAPTURE_STATUS_META.INCOMPLETE.label).toBe('Incompleta');
    expect(CAPTURE_STATUS_META.ERROR.label).toBe('Con error');
    expect(CAPTURE_STATUS_META.RUNNING.label).toBe('En curso');
  });
});
