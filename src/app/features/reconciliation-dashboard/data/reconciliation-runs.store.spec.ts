import { TestBed } from '@angular/core/testing';
import { NetsuiteRequest } from './bank-report-api.service';
import { LineResolution } from './line-resolution.model';
import { MOCK_RECONCILIATION_RUNS } from '../../../../testing/fixtures/reconciliation-runs.fixture';
import { ReconciliationRunsStore } from './reconciliation-runs.store';

// `localStorage` en memoria: aísla el store (en Node 26 el global puede no funcionar).
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, String(value)),
  };
}

const STORAGE_KEY = 'conciliation.runs.local.v1';
const NETSUITE: NetsuiteRequest = { status: 'PENDING', requestedAt: '2026-10-16T10:00:00Z', residualThreshold: 5000, lines: [] };

describe('ReconciliationRunsStore', () => {
  let store: ReconciliationRunsStore;

  beforeEach(() => {
    // El store es `root` y lee localStorage al crearse: TestBed nuevo y almacenamiento limpio.
    vi.stubGlobal('localStorage', memoryStorage());
    TestBed.resetTestingModule();
    store = TestBed.inject(ReconciliationRunsStore);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  const seed = () => store.upsert(MOCK_RECONCILIATION_RUNS);
  const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');

  it('arranca vacío: sin datos simulados', () => {
    expect(store.runs()).toEqual([]);
    expect(store.find('CON-0001')).toBeNull();
    expect(store.pendingReversals()).toEqual([]);
  });

  describe('runs', () => {
    beforeEach(seed);

    it('ordena por fecha de creación desc y luego por id desc', () => {
      expect(store.runs().map((r) => r.id)).toEqual([
        'CON-0010',
        'CON-0009',
        'CON-0008',
        'CON-0007',
        'CON-0006',
        'CON-0005',
        'CON-0004',
        'CON-0003',
        'CON-0002',
        'CON-0001',
      ]);
    });

    it('a igual fecha de creación, el id mayor va primero (comparación numérica)', () => {
      store.upsert([
        { ...MOCK_RECONCILIATION_RUNS[0], id: '9', createdAt: '2026-12-01' },
        { ...MOCK_RECONCILIATION_RUNS[0], id: '10', createdAt: '2026-12-01' },
      ]);

      expect(store.runs().slice(0, 2).map((r) => r.id)).toEqual(['10', '9']);
    });

    it('ordena instantes ISO con hora del más reciente al más antiguo', () => {
      store.upsert([
        { ...MOCK_RECONCILIATION_RUNS[0], id: '100', createdAt: '2026-12-01T08:00:00Z' },
        { ...MOCK_RECONCILIATION_RUNS[0], id: '101', createdAt: '2026-12-01T18:00:00Z' },
      ]);

      expect(store.runs().slice(0, 2).map((r) => r.id)).toEqual(['101', '100']);
    });
  });

  describe('upsert', () => {
    it('guarda las corridas recibidas', () => {
      seed();

      expect(store.runs()).toHaveLength(10);
    });

    it('reemplaza una corrida con el mismo id sin duplicarla', () => {
      seed();
      const updated = { ...MOCK_RECONCILIATION_RUNS[6], status: 'conciliado' as const, salesCount: 999 };

      store.upsert([updated]);

      expect(store.runs()).toHaveLength(10);
      expect(store.find('CON-0007')).toEqual(updated);
    });

    it('una lista vacía no cambia nada', () => {
      seed();
      const before = store.runs();

      store.upsert([]);

      expect(store.runs()).toBe(before);
    });
  });

  describe('find', () => {
    beforeEach(seed);

    it('devuelve la conciliación con ese id', () => {
      expect(store.find('CON-0003')).toMatchObject({
        id: 'CON-0003',
        storeName: 'Hipermar Fish H69E',
        status: 'desconciliado',
      });
    });

    it('devuelve null si el id no existe', () => {
      expect(store.find('CON-9999')).toBeNull();
    });

    it('devuelve null si el id es undefined, null o vacío', () => {
      expect(store.find(undefined)).toBeNull();
      expect(store.find(null)).toBeNull();
      expect(store.find('')).toBeNull();
    });
  });

  describe('desconciliación local (overlay de estados)', () => {
    beforeEach(seed);

    it('requestUnreconcile deja solo esa corrida en "desconciliacion_pendiente" y guarda el motivo', () => {
      const before = store.runs();

      store.requestUnreconcile('CON-0001', 'Depósito duplicado', 'Ana');

      expect(store.find('CON-0001')?.status).toBe('desconciliacion_pendiente');
      expect(store.reasonOf('CON-0001')).toBe('Depósito duplicado');
      expect(store.pendingReversals()).toEqual(['CON-0001']);
      for (const run of before.filter((r) => r.id !== 'CON-0001')) {
        expect(store.find(run.id)).toEqual(run);
      }
    });

    it('se refleja en `runs` sin alterar el orden ni la cantidad', () => {
      const idsBefore = store.runs().map((r) => r.id);

      store.requestUnreconcile('CON-0009', 'Motivo', 'Ana');

      expect(store.runs().map((r) => r.id)).toEqual(idsBefore);
      expect(store.runs().find((r) => r.id === 'CON-0009')?.status).toBe('desconciliacion_pendiente');
    });

    it('failUnreconcile pasa a "error_reversion" conservando el motivo; retry vuelve a pendiente', () => {
      store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');

      store.failUnreconcile('CON-0001', 'NetSuite no respondió');
      expect(store.find('CON-0001')?.status).toBe('error_reversion');
      expect(store.reasonOf('CON-0001')).toBe('Motivo');
      expect(store.pendingReversals()).toEqual([]);

      store.retryUnreconcile('CON-0001', 'Luis');
      expect(store.find('CON-0001')?.status).toBe('desconciliacion_pendiente');
      expect(store.reasonOf('CON-0001')).toBe('Motivo');
      expect(store.pendingReversals()).toEqual(['CON-0001']);
    });

    it('completeUnreconcile deja la corrida "desconciliado"', () => {
      store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');

      store.completeUnreconcile('CON-0001');

      expect(store.find('CON-0001')?.status).toBe('desconciliado');
      expect(store.pendingReversals()).toEqual([]);
    });

    it('se superpone a una corrida conciliada que vuelve a llegar del backend', () => {
      store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');

      store.upsert([{ ...MOCK_RECONCILIATION_RUNS[0], status: 'conciliado' }]);

      expect(store.find('CON-0001')?.status).toBe('desconciliacion_pendiente');
    });

    it('si el back dice "pendiente" o "desconciliado", manda el back', () => {
      store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');
      const run = MOCK_RECONCILIATION_RUNS[0];

      expect(store.withLocalStatus({ ...run, status: 'pendiente' }).status).toBe('pendiente');
      expect(store.withLocalStatus({ ...run, status: 'desconciliado' }).status).toBe('desconciliado');
    });

    it('withLocalStatus no muta la corrida y sin estado local la devuelve tal cual', () => {
      const run = MOCK_RECONCILIATION_RUNS[1];
      expect(store.withLocalStatus(run)).toBe(run);

      store.requestUnreconcile(run.id, 'Motivo', 'Ana');

      expect(store.withLocalStatus(run)).toEqual({ ...run, status: 'desconciliacion_pendiente' });
      expect(run.status).toBe('conciliado');
    });

    it('reasonOf devuelve "" si no se pidió desconciliar', () => {
      expect(store.reasonOf('CON-0002')).toBe('');
    });
  });

  describe('historial', () => {
    it('registra cada paso con usuario, motivo y detalle, del más reciente al más antiguo', () => {
      store.requestUnreconcile('CON-0001', 'Depósito duplicado', 'Ana');
      store.failUnreconcile('CON-0001', 'Timeout');
      store.retryUnreconcile('CON-0001', 'Luis');
      store.completeUnreconcile('CON-0001');

      expect(store.historyOf('CON-0001').map(({ type, user, reason, detail }) => ({ type, user, reason, detail }))).toEqual([
        { type: 'desconciliada', user: 'Sistema', reason: '', detail: '' },
        { type: 'reintento_reversion', user: 'Luis', reason: '', detail: '' },
        { type: 'error_reversion', user: 'Sistema', reason: '', detail: 'Timeout' },
        { type: 'desconciliacion_solicitada', user: 'Ana', reason: 'Depósito duplicado', detail: '' },
      ]);
    });

    it('cada evento lleva un id único y la hora en ISO', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-01T10:00:00Z'));
      try {
        store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');
        store.completeUnreconcile('CON-0001');
      } finally {
        vi.useRealTimers();
      }

      const history = store.historyOf('CON-0001');
      expect(history.every((e) => e.at === '2026-11-01T10:00:00.000Z')).toBe(true);
      expect(new Set(history.map((e) => e.id)).size).toBe(2);
    });

    it('es por corrida: otra corrida no tiene historial', () => {
      store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');

      expect(store.historyOf('CON-0002')).toEqual([]);
    });

    it('historyOf devuelve una copia: modificarla no altera el store', () => {
      store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');

      (store.historyOf('CON-0001') as unknown[]).pop();

      expect(store.historyOf('CON-0001')).toHaveLength(1);
    });
  });

  describe('resoluciones por línea', () => {
    const pendiente: LineResolution = { rowId: 'r1', type: 'pendiente', comment: 'Revisar con el banco' };
    const ajuste: LineResolution = {
      rowId: 'r1',
      type: 'ajuste',
      comment: 'Ajuste por comisión',
      movements: [],
    };

    it('sin runId o sin acciones devuelve un mapa vacío', () => {
      expect(store.resolutionsOf(undefined).size).toBe(0);
      expect(store.resolutionsOf(null).size).toBe(0);
      expect(store.resolutionsOf('CON-0001').size).toBe(0);
    });

    it('saveResolution guarda la acción por id de línea y por corrida', () => {
      store.saveResolution('CON-0001', pendiente);

      expect(store.resolutionsOf('CON-0001').get('r1')).toEqual(pendiente);
      expect(store.resolutionsOf('CON-0002').size).toBe(0);
    });

    it('una nueva acción de la misma línea reemplaza la anterior', () => {
      store.saveResolution('CON-0001', pendiente);
      store.saveResolution('CON-0001', { ...pendiente, rowId: 'r2' });

      store.saveResolution('CON-0001', ajuste);

      const map = store.resolutionsOf('CON-0001');
      expect(map.size).toBe(2);
      expect(map.get('r1')).toEqual(ajuste);
    });

    it('sin `log` no anota en el historial; con `log` registra "linea_resuelta"', () => {
      store.saveResolution('CON-0001', pendiente);
      expect(store.historyOf('CON-0001')).toEqual([]);

      store.saveResolution('CON-0001', ajuste, { user: 'Ana', reference: 'AUT-1' });

      expect(store.historyOf('CON-0001')).toEqual([
        expect.objectContaining({ type: 'linea_resuelta', user: 'Ana', reason: 'Ajuste por comisión', detail: 'AUT-1' }),
      ]);
    });

    it('clearResolution quita solo la acción de esa línea', () => {
      store.saveResolution('CON-0001', pendiente);
      store.saveResolution('CON-0001', { ...pendiente, rowId: 'r2' });

      store.clearResolution('CON-0001', 'r1');

      expect([...store.resolutionsOf('CON-0001').keys()]).toEqual(['r2']);
    });
  });

  describe('solicitud de asiento a NetSuite', () => {
    it('sin runId o sin solicitud guardada devuelve null', () => {
      expect(store.netsuiteOf('CON-0001')).toBeNull();
      expect(store.netsuiteOf(null)).toBeNull();
      expect(store.netsuiteOf(undefined)).toBeNull();
      expect(store.netsuiteOf('')).toBeNull();
    });

    it('saveNetsuite la guarda por corrida y una nueva reemplaza a la anterior', () => {
      store.saveNetsuite('CON-0001', NETSUITE);
      expect(store.netsuiteOf('CON-0001')).toEqual(NETSUITE);
      expect(store.netsuiteOf('CON-0002')).toBeNull();

      const sent = { ...NETSUITE, status: 'SENT' };
      store.saveNetsuite('CON-0001', sent);
      expect(store.netsuiteOf('CON-0001')).toEqual(sent);
    });

    it('se persiste y una instancia nueva la recupera', () => {
      store.saveNetsuite('CON-0001', NETSUITE);
      TestBed.tick();
      expect(stored().netsuite).toEqual({ 'CON-0001': NETSUITE });

      TestBed.resetTestingModule();
      expect(TestBed.inject(ReconciliationRunsStore).netsuiteOf('CON-0001')).toEqual(NETSUITE);
    });

    it('un estado guardado sin netsuite (forma anterior) arranca sin solicitudes', () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ unreconciles: {}, history: {}, resolutions: {} }));
      TestBed.resetTestingModule();

      expect(TestBed.inject(ReconciliationRunsStore).netsuiteOf('CON-0001')).toBeNull();
    });
  });

  describe('persistencia en localStorage', () => {
    it('guarda desconciliaciones, historial y resoluciones al ejecutar el effect', () => {
      store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');
      store.saveResolution('CON-0001', { rowId: 'r1', type: 'pendiente', comment: 'Nota' });
      TestBed.tick();

      const state = stored();
      expect(state.unreconciles).toEqual({ 'CON-0001': { status: 'desconciliacion_pendiente', reason: 'Motivo' } });
      expect(state.history['CON-0001']).toHaveLength(1);
      expect(state.resolutions['CON-0001']).toEqual([{ rowId: 'r1', type: 'pendiente', comment: 'Nota' }]);
    });

    it('una instancia nueva recupera el estado guardado (p. ej. tras recargar)', () => {
      store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');
      store.saveResolution('CON-0001', { rowId: 'r1', type: 'pendiente', comment: 'Nota' });
      TestBed.tick();

      TestBed.resetTestingModule();
      const reloaded = TestBed.inject(ReconciliationRunsStore);
      reloaded.upsert(MOCK_RECONCILIATION_RUNS);

      expect(reloaded.find('CON-0001')?.status).toBe('desconciliacion_pendiente');
      expect(reloaded.reasonOf('CON-0001')).toBe('Motivo');
      expect(reloaded.pendingReversals()).toEqual(['CON-0001']);
      expect(reloaded.historyOf('CON-0001')).toHaveLength(1);
      expect(reloaded.resolutionsOf('CON-0001').has('r1')).toBe(true);
    });

    it('con un valor corrupto arranca vacío sin fallar', () => {
      localStorage.setItem(STORAGE_KEY, '{no es json');
      TestBed.resetTestingModule();

      const fresh = TestBed.inject(ReconciliationRunsStore);

      expect(fresh.pendingReversals()).toEqual([]);
      expect(fresh.historyOf('CON-0001')).toEqual([]);
    });

    it('un estado parcial se completa con colecciones vacías', () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ unreconciles: { 'CON-0002': { status: 'error_reversion', reason: 'X' } } }));
      TestBed.resetTestingModule();

      const fresh = TestBed.inject(ReconciliationRunsStore);
      fresh.upsert(MOCK_RECONCILIATION_RUNS);

      expect(fresh.find('CON-0002')?.status).toBe('error_reversion');
      expect(fresh.historyOf('CON-0002')).toEqual([]);
      expect(fresh.resolutionsOf('CON-0002').size).toBe(0);
    });
  });

  describe('aislamiento entre pruebas', () => {
    it('lo guardado en una prueba no persiste en la siguiente (parte 1)', () => {
      seed();
      store.requestUnreconcile('CON-0001', 'Motivo', 'Ana');
      TestBed.tick();

      expect(store.runs()).toHaveLength(10);
    });

    it('lo guardado en una prueba no persiste en la siguiente (parte 2)', () => {
      expect(store.runs()).toEqual([]);
      seed();
      expect(store.find('CON-0001')?.status).toBe('conciliado');
    });
  });
});
